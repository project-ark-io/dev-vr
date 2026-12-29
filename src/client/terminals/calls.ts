import type { z } from 'zod';
import {
  lockReply,
  screenReply,
  terminalsReply,
  type LockReply,
  type ScreenReply,
  type TerminalsReply,
} from '../../model/api.ts';
import type { TerminalInput } from '../../model/schema.ts';

export class Refused extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Refused with status ${status}`);
    this.status = status;
  }
}

export interface TerminalCalls {
  lock(): Promise<LockReply>;
  /** Asks for the passkey. Has to be started by a press. */
  unlock(): Promise<void>;
  addPasskey(code: string): Promise<void>;
  close(): Promise<void>;
  list(): Promise<TerminalsReply>;
  /** Waits until the screen differs from `after`. */
  screen(id: string, after: string | null, signal: AbortSignal): Promise<ScreenReply>;
  send(id: string, input: TerminalInput): Promise<void>;
}

async function call(path: string, options: RequestInit = {}): Promise<unknown> {
  const response = await fetch(path, options);
  if (!response.ok) throw new Refused(response.status);
  return response.json();
}

const read = async <T>(schema: z.ZodType<T>, path: string, options?: RequestInit): Promise<T> =>
  schema.parse(await call(path, options));

const post = (path: string, body: unknown = {}) =>
  call(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

function answerOf(credential: Credential | null): unknown {
  if (!(credential instanceof PublicKeyCredential)) throw new Error('No passkey was given');
  return credential.toJSON();
}

const terminalPath = (id: string) => `/api/terminals/${encodeURIComponent(id)}`;

export const serverCalls: TerminalCalls = {
  lock: () => read(lockReply, '/api/lock'),
  unlock: async () => {
    const options = (await post('/api/lock/unlock-start')) as PublicKeyCredentialRequestOptionsJSON;
    const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);
    const response = answerOf(await navigator.credentials.get({ publicKey }));
    await post('/api/lock/unlock', { response });
  },
  addPasskey: async (code) => {
    const options = (await post('/api/lock/setup-start', {
      code,
    })) as PublicKeyCredentialCreationOptionsJSON;
    const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options);
    const response = answerOf(await navigator.credentials.create({ publicKey }));
    await post('/api/lock/setup', { code, response });
  },
  close: async () => void (await post('/api/lock/close')),
  list: () => read(terminalsReply, '/api/terminals'),
  screen: (id, after, signal) => {
    const query = after ? `?after=${encodeURIComponent(after)}` : '';
    return read(screenReply, `${terminalPath(id)}${query}`, { signal });
  },
  send: async (id, input) => void (await post(`${terminalPath(id)}/input`, input)),
};
