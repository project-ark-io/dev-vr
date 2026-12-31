import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { z } from 'zod';
import type {
  AskReply,
  CollectReply,
  LockReply,
  ScreenReply,
  TerminalsReply,
} from '../../model/api.ts';
import type { TerminalAdapter } from '../../model/adapters.ts';
import { strokesSchema, terminalInput } from '../../model/schema.ts';
import type { KeyFile } from './key-file.ts';
import { LiveLog } from './live-log.ts';
import { longestMs, type Lock, type Visitor } from './lock.ts';

const cookieName = '__Host-dev-vr-unlock';
const largestBody = 32 * 1024;
const checkEveryMs = 150;
const longestWaitMs = 20_000;
const mostWaiting = 8;

interface Reply {
  status: number;
  body: unknown;
  /** Sets the unlock cookie, or clears it when empty. */
  token?: string;
}

const refuse = (status: number, error: string): Reply => ({ status, body: { error } });
const locked = refuse(401, 'Terminals are locked');
const gone = refuse(404, 'That terminal has closed');

const setupStart = z.strictObject({ code: z.string().max(100) });
/** The library checks everything inside a passkey response. */
const passkeyResponse = z.looseObject({ id: z.string().max(2000) });
const setupFinish = setupStart.extend({ response: passkeyResponse });
const approveStart = z.strictObject({ number: z.string().regex(/^\d{4}$/) });
const approveFinish = approveStart.extend({ response: passkeyResponse });
const askSecret = z.strictObject({ secret: z.string().max(100) });
const unlockFinish = z.strictObject({ response: passkeyResponse });

export interface TerminalParts {
  terminals: TerminalAdapter | null;
  lock: Lock;
  file: KeyFile;
}

export const isTerminalPath = (path: string) => /^\/api\/(lock|terminals)(\/|$)/.test(path);

/** Everything about terminals. All of it except the lock itself needs the lock to be open. */
export class TerminalRoutes {
  readonly #terminals: TerminalAdapter | null;
  readonly #lock: Lock;
  readonly #file: KeyFile;
  readonly #live: LiveLog;
  #waiting = 0;

  constructor({ terminals, lock, file }: TerminalParts) {
    this.#terminals = terminals;
    this.#lock = lock;
    this.#file = file;
    this.#live = new LiveLog((user, event) => file.note(user, event));
  }

  async handle(request: IncomingMessage, response: ServerResponse, user: string): Promise<void> {
    const reply = await this.#answer(request, response, user).catch((error: unknown) => {
      if (error instanceof BadRequest) return refuse(error.status, error.message);
      if (error instanceof z.ZodError) return refuse(400, 'Something is missing');
      return refuse(502, 'That did not work');
    });
    if (response.destroyed) return;
    if (reply.token !== undefined) {
      const age = reply.token ? longestMs / 1000 : 0;
      const rules = `Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
      response.setHeader('set-cookie', `${cookieName}=${reply.token}; ${rules}`);
    }
    response.writeHead(reply.status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    response.end(JSON.stringify(reply.body));
  }

  async #answer(request: IncomingMessage, response: ServerResponse, user: string): Promise<Reply> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const visitor = readVisitor(request, user);
    const token = readToken(request);
    const isOpen = () => this.#terminals !== null && this.#lock.isOpen(visitor, token);
    if (request.method === 'GET' && url.pathname === '/api/lock') {
      const offered = this.#terminals !== null;
      const ready = offered && this.#lock.isReady(visitor);
      return { status: 200, body: { offered, ready, open: isOpen() } satisfies LockReply };
    }
    if (!this.#terminals) return refuse(404, 'This workspace has no terminals');
    if (request.method === 'POST' && url.pathname.startsWith('/api/lock/')) {
      return this.#changeLock(url.pathname, { visitor, token, body: await readBody(request) });
    }
    if (!isOpen()) return locked;
    if (request.method === 'GET' && url.pathname === '/api/terminals') {
      const terminals = await this.#terminals.listTerminals();
      return { status: 200, body: { terminals } satisfies TerminalsReply };
    }
    const match = /^\/api\/terminals\/([^/]{1,100})(\/input|\/keys)?$/.exec(url.pathname);
    const id = match?.[1] ? decode(match[1]) : null;
    if (id === null) return refuse(404, 'Not found');
    if (request.method === 'GET' && !match?.[2]) {
      const after = url.searchParams.get('after');
      return this.#waitForScreen(id, { after, isOpen, isGone: () => response.destroyed });
    }
    if (request.method !== 'POST' || !match?.[2]) return refuse(405, 'Not allowed');
    if (match[2] === '/keys') {
      const { strokes } = strokesSchema.parse(await readBody(request));
      this.#live.add(user, id, strokes.length);
      return (await this.#terminals.press(id, strokes)) ? { status: 200, body: {} } : gone;
    }
    const input = terminalInput.safeParse(await readBody(request));
    if (!input.success) return refuse(400, 'Send one line of text, a key, or both');
    // Written down first, so nothing is ever sent without a record.
    const { text, key } = input.data;
    const what = [text && `${text.length} characters`, key].filter(Boolean).join(' and ');
    this.#file.note(user, `sent ${what} to ${JSON.stringify(id)}`);
    return (await this.#terminals.send(id, input.data)) ? { status: 200, body: {} } : gone;
  }

  async #changeLock(
    path: string,
    { visitor, token, body }: { visitor: Visitor; token: string | null; body: unknown },
  ): Promise<Reply> {
    const wrongCode = refuse(403, 'That code is wrong or too old');
    const failed = refuse(403, 'That passkey did not work');
    if (path === '/api/lock/setup-start') {
      const options = await this.#lock.startSetup(visitor, setupStart.parse(body).code);
      return options ? { status: 200, body: options } : wrongCode;
    }
    if (path === '/api/lock/setup') {
      const { code, response } = setupFinish.parse(body);
      const answer = response as unknown as RegistrationResponseJSON;
      const opened = await this.#lock.finishSetup(visitor, code, answer).catch(() => null);
      return opened ? { status: 200, body: {}, token: opened } : failed;
    }
    if (path === '/api/lock/unlock-start') {
      return { status: 200, body: await this.#lock.startUnlock(visitor) };
    }
    if (path === '/api/lock/unlock') {
      const answer = unlockFinish.parse(body).response as unknown as AuthenticationResponseJSON;
      const opened = await this.#lock.finishUnlock(visitor, answer).catch(() => null);
      return opened ? { status: 200, body: {}, token: opened } : failed;
    }
    if (/^\/api\/lock\/(ask|approve)/.test(path)) return this.#changeAsk(path, visitor, body);
    if (path === '/api/lock/close') {
      this.#lock.close(token);
      return { status: 200, body: {}, token: '' };
    }
    return refuse(404, 'Not found');
  }

  /** One device asks, another approves it with a passkey, and the first collects the answer. */
  async #changeAsk(path: string, visitor: Visitor, body: unknown): Promise<Reply> {
    const noNumber = refuse(404, 'Nothing is waiting with that number');
    if (path === '/api/lock/ask') {
      const asked = this.#lock.ask(visitor);
      return asked
        ? { status: 200, body: asked satisfies AskReply }
        : refuse(403, 'Add a passkey first');
    }
    if (path === '/api/lock/ask-collect') {
      const answer = this.#lock.collect(visitor, askSecret.parse(body).secret);
      if (answer === null) return refuse(410, 'That request is over');
      if (answer === 'waiting') {
        return { status: 200, body: { open: false } satisfies CollectReply };
      }
      return { status: 200, body: { open: true } satisfies CollectReply, token: answer.token };
    }
    if (path === '/api/lock/ask-stop') {
      this.#lock.stopAsking(askSecret.parse(body).secret);
      return { status: 200, body: {} };
    }
    if (path === '/api/lock/approve-start') {
      const options = await this.#lock.startApproval(visitor, approveStart.parse(body).number);
      return options ? { status: 200, body: options } : noNumber;
    }
    if (path === '/api/lock/approve') {
      const { number, response } = approveFinish.parse(body);
      const answer = response as unknown as AuthenticationResponseJSON;
      const approved = await this.#lock.finishApproval(visitor, number, answer).catch(() => false);
      return approved ? { status: 200, body: {} } : refuse(403, 'That passkey did not work');
    }
    return refuse(404, 'Not found');
  }

  /** Answers when the screen differs from `after`, or after a while with the same one. */
  async #waitForScreen(
    id: string,
    wait: { after: string | null; isOpen: () => boolean; isGone: () => boolean },
  ): Promise<Reply> {
    if (this.#waiting >= mostWaiting) return refuse(429, 'Too many terminals are being watched');
    this.#waiting++;
    try {
      const end = Date.now() + longestWaitMs;
      for (;;) {
        const screen = await this.#terminals?.readScreen(id);
        if (!screen) return gone;
        const stamp = createHash('sha256').update(JSON.stringify(screen)).digest('base64url');
        // Checked again here, because locking must also stop a screen that is already being watched.
        if (!wait.isOpen()) return locked;
        if (stamp !== wait.after || Date.now() > end || wait.isGone()) {
          return { status: 200, body: { stamp, screen } satisfies ScreenReply };
        }
        await delay(checkEveryMs);
      }
    } finally {
      this.#waiting--;
    }
  }
}

class BadRequest extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function readVisitor({ headers }: IncomingMessage, user: string): Visitor {
  const { host = '' } = headers;
  const name = host.replace(/:\d+$/, '');
  const isLocal = name === 'localhost' || name === '127.0.0.1' || name === '[::1]';
  return { user, host: name, origin: `${isLocal ? 'http' : 'https'}://${host}` };
}

function readToken({ headers }: IncomingMessage): string | null {
  const parts = (headers.cookie ?? '').split(';').map((part) => part.trim());
  const found = parts.find((part) => part.startsWith(`${cookieName}=`));
  return found?.slice(cookieName.length + 1) || null;
}

/** Only this app's own page may change anything, and only with JSON, which another site can't send. */
async function readBody(request: IncomingMessage): Promise<unknown> {
  const { origin } = readVisitor(request, '');
  if (request.headers.origin !== origin) throw new BadRequest(403, 'Not allowed');
  if (request.headers['content-type'] !== 'application/json') {
    throw new BadRequest(415, 'Send JSON');
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > largestBody) throw new BadRequest(413, 'Too much was sent');
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new BadRequest(400, 'That is not valid JSON');
  }
}

function decode(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}
