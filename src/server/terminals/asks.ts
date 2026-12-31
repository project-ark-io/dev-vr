import { createHash, randomBytes, randomInt } from 'node:crypto';

export const askMs = 3 * 60_000;
const mostPerPerson = 3;

/** One device waiting to be unlocked by another. */
interface Ask {
  id: string;
  /** Only the device that asked knows the secret, so nobody else can collect the answer. */
  secretHash: string;
  number: string;
  user: string;
  host: string;
  expiresAt: number;
  /** The passkey that approved it. */
  passkeyId: string | null;
}
type Person = Pick<Ask, 'user' | 'host'>;

const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * Devices waiting for approval. The number only says which one the person means; it unlocks nothing
 * without their passkey. No two waiting devices share a number, so approving the one in front of
 * you can never approve somebody else's.
 */
export class Asks {
  readonly #now: () => number;
  #asks: Ask[] = [];

  constructor(now: () => number) {
    this.#now = now;
  }

  add({ user, host }: Person): { number: string; secret: string } {
    this.#dropOld();
    const mine = this.#asks.filter((ask) => ask.user === user && ask.host === host);
    const extra = mine.slice(0, Math.max(0, mine.length - mostPerPerson + 1));
    this.#asks = this.#asks.filter((ask) => !extra.includes(ask));
    const secret = randomBytes(32).toString('base64url');
    const number = this.#newNumber();
    this.#asks.push({
      id: randomBytes(16).toString('hex'),
      secretHash: hash(secret),
      number,
      user,
      host,
      expiresAt: this.#now() + askMs,
      passkeyId: null,
    });
    return { number, secret };
  }

  /** The id of the waiting device showing this number. */
  find({ user, host }: Person, number: string): string | null {
    this.#dropOld();
    const found = this.#asks.find(
      (ask) => ask.number === number && ask.user === user && ask.host === host && !ask.passkeyId,
    );
    return found?.id ?? null;
  }

  approve(id: string, passkeyId: string): boolean {
    this.#dropOld();
    const ask = this.#asks.find((item) => item.id === id && !item.passkeyId);
    if (ask) ask.passkeyId = passkeyId;
    return ask !== undefined;
  }

  /** Hands over an approval once. Null means the wait is over without one. */
  collect({ user, host }: Person, secret: string): { passkeyId: string } | 'waiting' | null {
    this.#dropOld();
    const key = hash(secret);
    const ask = this.#asks.find(
      (item) => item.secretHash === key && item.user === user && item.host === host,
    );
    if (!ask) return null;
    if (!ask.passkeyId) return 'waiting';
    this.#asks = this.#asks.filter((item) => item !== ask);
    return { passkeyId: ask.passkeyId };
  }

  drop(secret: string): void {
    const key = hash(secret);
    this.#asks = this.#asks.filter((ask) => ask.secretHash !== key);
  }

  #newNumber(): string {
    for (;;) {
      const number = String(randomInt(1000, 10_000));
      if (!this.#asks.some((ask) => ask.number === number)) return number;
    }
  }

  #dropOld(): void {
    this.#asks = this.#asks.filter(({ expiresAt }) => expiresAt >= this.#now());
  }
}
