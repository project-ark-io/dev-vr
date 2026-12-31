import { createHash, randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { Asks } from './asks.ts';
import type { KeyFile, Passkey } from './key-file.ts';

/** Who is asking, and from which address. A passkey is tied to both. */
export interface Visitor {
  user: string;
  /** Without a port. */
  host: string;
  origin: string;
}

const challengeMs = 2 * 60_000;
const mostChallenges = 50;
/** Open terminals lock after this long without a request, and always after a working day. */
export const idleMs = 30 * 60_000;
export const longestMs = 8 * 60 * 60_000;

interface Session {
  user: string;
  host: string;
  passkeyId: string;
  openedAt: number;
  usedAt: number;
}

const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * This computer's own lock, checked here and not at the gateway. A stolen sign-in is not enough to
 * open it: that takes the owner's fingerprint, face or PIN on a device they added themselves.
 */
export class Lock {
  readonly #file: KeyFile;
  readonly #now: () => number;
  readonly #asks: Asks;
  readonly #sessions = new Map<string, Session>();
  readonly #challenges = new Map<string, { visitor: Visitor; use: string; expiresAt: number }>();

  constructor(file: KeyFile, now: () => number = Date.now) {
    this.#file = file;
    this.#now = now;
    this.#asks = new Asks(now);
  }

  isReady(visitor: Visitor): boolean {
    return this.#passkeysOf(visitor).length > 0;
  }

  /** Null when the one-time code is wrong, used or too old. */
  async startSetup(visitor: Visitor, code: string) {
    if (!this.#checkCode(visitor, code)) return null;
    const options = await generateRegistrationOptions({
      rpName: 'Dev VR',
      rpID: visitor.host,
      userName: visitor.user,
      excludeCredentials: this.#passkeysOf(visitor).map(({ id }) => ({ id })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    });
    this.#remember(options.challenge, visitor, 'setup');
    return options;
  }

  async finishSetup(
    visitor: Visitor,
    code: string,
    response: RegistrationResponseJSON,
  ): Promise<string | null> {
    if (!this.#checkCode(visitor, code)) return null;
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response,
      expectedChallenge: (challenge) => this.#use(challenge, visitor, 'setup'),
      expectedOrigin: visitor.origin,
      expectedRPID: visitor.host,
      requireUserVerification: true,
    });
    if (!verified) return null;
    const { id, publicKey, counter } = registrationInfo.credential;
    // Checked again because verifying takes a moment, and one code may add only one passkey.
    if (!this.#checkCode(visitor, code)) return null;
    this.#file.add({
      id,
      publicKey: Buffer.from(publicKey).toString('base64url'),
      counter,
      user: visitor.user,
      host: visitor.host,
      createdAt: new Date(this.#now()).toISOString(),
    });
    this.#file.note(visitor.user, 'added a passkey');
    return this.#open(visitor, id);
  }

  async startUnlock(visitor: Visitor) {
    return this.#startCheck(visitor, 'unlock');
  }

  async #startCheck(visitor: Visitor, use: string) {
    const options = await generateAuthenticationOptions({
      rpID: visitor.host,
      userVerification: 'required',
      allowCredentials: this.#passkeysOf(visitor).map(({ id }) => ({ id })),
    });
    this.#remember(options.challenge, visitor, use);
    return options;
  }

  /** Returns a new session token, or null. */
  async finishUnlock(
    visitor: Visitor,
    response: AuthenticationResponseJSON,
  ): Promise<string | null> {
    const passkeyId = await this.#check(visitor, response, 'unlock');
    if (!passkeyId) return null;
    this.#file.note(visitor.user, 'unlocked terminals');
    return this.#open(visitor, passkeyId);
  }

  /** Lets this device wait for another one, such as a phone, to unlock it. Null without a passkey. */
  ask(visitor: Visitor) {
    return this.isReady(visitor) ? this.#asks.add(visitor) : null;
  }

  /** Null when no waiting device shows this number. */
  async startApproval(visitor: Visitor, number: string) {
    const id = this.#asks.find(visitor, number);
    return id ? this.#startCheck(visitor, `approve ${id}`) : null;
  }

  /** The passkey answers for one waiting device only. It doesn't unlock the device it is on. */
  async finishApproval(
    visitor: Visitor,
    number: string,
    response: AuthenticationResponseJSON,
  ): Promise<boolean> {
    const id = this.#asks.find(visitor, number);
    if (!id) return false;
    const passkeyId = await this.#check(visitor, response, `approve ${id}`);
    if (!passkeyId || !this.#asks.approve(id, passkeyId)) return false;
    this.#file.note(visitor.user, 'approved another device');
    return true;
  }

  /** Returns a new session token once approved, or null when the wait is over. */
  collect(visitor: Visitor, secret: string): { token: string } | 'waiting' | null {
    const answer = this.#asks.collect(visitor, secret);
    if (!answer || answer === 'waiting') return answer;
    this.#file.note(visitor.user, 'unlocked terminals on the approved device');
    return { token: this.#open(visitor, answer.passkeyId) };
  }

  stopAsking(secret: string): void {
    this.#asks.drop(secret);
  }

  /** Returns the id of the passkey that gave this answer, or null. */
  async #check(
    visitor: Visitor,
    response: AuthenticationResponseJSON,
    use: string,
  ): Promise<string | null> {
    const passkey = this.#passkeysOf(visitor).find(({ id }) => id === response.id);
    if (!passkey) return null;
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response,
      expectedChallenge: (challenge) => this.#use(challenge, visitor, use),
      expectedOrigin: visitor.origin,
      expectedRPID: visitor.host,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
        counter: passkey.counter,
      },
    });
    if (!verified) return null;
    this.#file.setCounter(passkey.id, authenticationInfo.newCounter);
    return passkey.id;
  }

  isOpen(visitor: Visitor, token: string | null): boolean {
    if (!token) return false;
    const key = hash(token);
    const session = this.#sessions.get(key);
    if (session?.user !== visitor.user || session.host !== visitor.host) return false;
    const now = this.#now();
    const expired = now - session.usedAt > idleMs || now - session.openedAt > longestMs;
    const removed = !this.#passkeysOf(visitor).some(({ id }) => id === session.passkeyId);
    if (expired || removed) {
      this.#sessions.delete(key);
      return false;
    }
    session.usedAt = now;
    return true;
  }

  close(token: string | null): void {
    if (token) this.#sessions.delete(hash(token));
  }

  #open({ user, host }: Visitor, passkeyId: string): string {
    const token = randomBytes(32).toString('base64url');
    const now = this.#now();
    this.#sessions.set(hash(token), { user, host, passkeyId, openedAt: now, usedAt: now });
    return token;
  }

  #checkCode({ user }: Visitor, code: string): boolean {
    const right = this.#file.checkCode(code, this.#now());
    if (!right) this.#file.note(user, 'tried a wrong or old setup code');
    return right;
  }

  #passkeysOf({ user, host }: Visitor): Passkey[] {
    return this.#file.passkeys.filter((passkey) => passkey.user === user && passkey.host === host);
  }

  #remember(challenge: string, visitor: Visitor, use: string): void {
    for (const [old, { expiresAt }] of this.#challenges) {
      if (expiresAt < this.#now() || this.#challenges.size >= mostChallenges) {
        this.#challenges.delete(old);
      }
    }
    this.#challenges.set(challenge, { visitor, use, expiresAt: this.#now() + challengeMs });
  }

  /** Each challenge works once, for the person and the purpose it was made for. */
  #use(challenge: string, { user, host }: Visitor, use: string): boolean {
    const found = this.#challenges.get(challenge);
    this.#challenges.delete(challenge);
    return (
      found !== undefined &&
      found.expiresAt >= this.#now() &&
      found.use === use &&
      found.visitor.user === user &&
      found.visitor.host === host
    );
  }
}
