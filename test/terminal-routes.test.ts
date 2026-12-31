import { createServer, request, type Server } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SampleTerminals } from '../src/adapters/sample/terminals.ts';
import { createApp } from '../src/server/app.ts';
import { KeyFile } from '../src/server/terminals/key-file.ts';
import { Lock } from '../src/server/terminals/lock.ts';
import { TerminalRoutes } from '../src/server/terminals/routes.ts';
import { loadWorkspace } from '../src/workspace/config.ts';
import { openWorkspace } from '../src/workspace/open.ts';
import { Authenticator } from './support/authenticator.ts';

const host = 'vr.lab.example.com';
const origin = `https://${host}`;
const user = 'owner@example.com';
const folder = mkdtempSync(join(tmpdir(), 'dev-vr-keys-'));
const file = new KeyFile(folder);
const terminals = new SampleTerminals();
const device = new Authenticator();
let server: Server;
let cookie: string;

interface Sent {
  body?: unknown;
  headers?: Record<string, string>;
}
interface Reply {
  status: number | undefined;
  body: Record<string, unknown>;
  cookie: string | undefined;
}

function ask(method: string, path: string, { body, headers = {} }: Sent = {}): Promise<Reply> {
  const { port } = server.address() as AddressInfo;
  const all = { host, 'x-gateway-user': user, origin, 'content-type': 'application/json' };
  return new Promise((resolve, reject) => {
    const options = { host: '127.0.0.1', port, path, method, headers: { ...all, ...headers } };
    const sent = request(options, (response) => {
      let text = '';
      response.on('data', (part) => (text += part));
      response.on('end', () => {
        const [set] = response.headers['set-cookie'] ?? [];
        resolve({ status: response.statusCode, body: JSON.parse(text), cookie: set });
      });
    });
    sent.on('error', reject).end(body === undefined ? undefined : JSON.stringify(body));
  });
}

beforeAll(async () => {
  const workspace = openWorkspace(await loadWorkspace('samples/workspace'));
  const routes = new TerminalRoutes({ terminals, lock: new Lock(file), file });
  const pages = () => {};
  server = createServer(createApp({ workspace, pages, terminals: routes, address: host }));
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const code = file.newCode();
  const started = await ask('POST', '/api/lock/setup-start', { body: { code } });
  const challenge = String(started.body['challenge']);
  const response = device.register({ host, origin, challenge });
  const finished = await ask('POST', '/api/lock/setup', { body: { code, response } });
  expect(finished.status).toBe(200);
  expect(finished.cookie).toMatch(/^__Host-.*; Secure; HttpOnly; SameSite=Strict$/);
  cookie = finished.cookie?.split(';')[0] ?? '';
});
afterAll(() => server.close());

const typed = { body: { text: 'hello' } };
const input = '/api/terminals/shell/input';

describe('terminal routes', () => {
  it('give a signed-in person nothing until they unlock', async () => {
    expect((await ask('GET', '/api/lock')).body).toEqual({
      offered: true,
      ready: true,
      open: false,
    });
    for (const [method, path] of [
      ['GET', '/api/terminals'],
      ['GET', '/api/terminals/shell'],
      ['GET', '/api/terminals/none'],
      ['POST', input],
    ] as const) {
      const reply = await ask(method, path, method === 'POST' ? typed : {});
      expect(reply, path).toMatchObject({ status: 401, body: { error: 'Terminals are locked' } });
    }
  });

  it('refuse another person, address or computer holding the same cookie', async () => {
    const others: Record<string, string>[] = [
      { 'x-gateway-user': 'other@example.com' },
      { host: 'localhost', 'x-gateway-user': user },
    ];
    for (const headers of others) {
      const reply = await ask('GET', '/api/terminals', { headers: { cookie, ...headers } });
      expect(reply.status).toBe(401);
    }
    const headers = { cookie, host: 'other.lab.example.com' };
    expect((await ask('GET', '/api/terminals', { headers })).status).toBe(403);
  });

  it('list, show and type once unlocked, and record that without the text', async () => {
    const headers = { cookie };
    const listed = await ask('GET', '/api/terminals', { headers });
    expect(listed.body['terminals']).toHaveLength(2);
    const body = { text: 'secret words', key: 'enter' };
    expect((await ask('POST', input, { headers, body })).status).toBe(200);
    const shown = await ask('GET', '/api/terminals/shell', { headers });
    expect(JSON.stringify(shown.body)).toContain('You sent: secret words');
    const log = readFileSync(join(folder, 'activity.log'), 'utf8');
    expect(log).toContain('sent 12 characters and enter to "shell"');
    expect(log).not.toContain('secret words');
  });

  it('take live typing, and record only when it started', async () => {
    const headers = { cookie };
    const live = '/api/terminals/shell/keys';
    const send = (strokes: unknown[]) => ask('POST', live, { headers, body: { strokes } });
    expect((await send([{ text: 'hush' }])).status).toBe(200);
    expect((await send([{ press: 'c', held: ['ctrl'] }])).status).toBe(200);
    const shown = await ask('GET', '/api/terminals/shell', { headers });
    expect(JSON.stringify(shown.body)).toContain('hush^C');
    const log = readFileSync(join(folder, 'activity.log'), 'utf8');
    expect(log.match(/started live typing in "shell"/g)).toHaveLength(1);
    expect(log).not.toContain('hush');
    const press = vi.spyOn(terminals, 'press');
    const body = { strokes: [{ text: 'x' }] };
    const foreign = { cookie, origin: 'https://hello.lab.example.com' };
    expect((await ask('POST', live, { body })).status).toBe(401);
    expect((await ask('POST', live, { body, headers: foreign })).status).toBe(403);
    for (const stroke of [
      { text: 'ls\nrm' },
      { press: 'kill-server', held: [] },
      { press: 'é', held: ['ctrl'] },
      { press: 'c', held: ['meta'] },
    ]) {
      expect((await send([stroke])).status, JSON.stringify(stroke)).toBe(400);
    }
    expect((await send([])).status).toBe(400);
    expect((await send(Array.from({ length: 101 }, () => ({ text: 'x' })))).status).toBe(400);
    expect(press).not.toHaveBeenCalled();
    press.mockRestore();
  });

  it('unlock a second device that was approved with a passkey', async () => {
    const asked = (await ask('POST', '/api/lock/ask', { body: {} })).body;
    const { number, secret } = asked;
    const collect = () => ask('POST', '/api/lock/ask-collect', { body: { secret } });
    expect(await collect()).toMatchObject({ status: 200, body: { open: false } });
    const wrong = await ask('POST', '/api/lock/approve-start', { body: { number: '0000' } });
    expect(wrong.status).toBe(404);
    const started = await ask('POST', '/api/lock/approve-start', { body: { number } });
    const challenge = String(started.body['challenge']);
    const response = device.answer({ host, origin, challenge });
    const foreign = { origin: 'https://hello.lab.example.com' };
    const body = { number, response };
    expect((await ask('POST', '/api/lock/approve', { body, headers: foreign })).status).toBe(403);
    const approved = await ask('POST', '/api/lock/approve', { body });
    expect(approved).toMatchObject({ status: 200, body: {} });
    // The phone approves without opening terminals on itself.
    expect(approved.cookie).toBeUndefined();
    const collected = await collect();
    expect(collected.body).toEqual({ open: true });
    const headers = { cookie: collected.cookie?.split(';')[0] ?? '' };
    expect((await ask('GET', '/api/terminals', { headers })).status).toBe(200);
    expect((await collect()).status).toBe(410);
  });

  it('refuse typing from another site, as a form, or with hidden control characters', async () => {
    const send = vi.spyOn(terminals, 'send');
    const refusals = [
      { headers: { cookie, origin: 'https://hello.lab.example.com' }, ...typed },
      { headers: { cookie, origin: 'null' }, ...typed },
      { headers: { cookie, 'sec-fetch-site': 'same-site' }, ...typed },
      { headers: { cookie, 'content-type': 'text/plain' }, ...typed },
      { headers: { cookie }, body: { text: 'ls\nrm' } },
      { headers: { cookie }, body: { text: '\u001b[A' } },
      { headers: { cookie }, body: { key: 'C-b' } },
      { headers: { cookie }, body: {} },
      { headers: { cookie }, body: { text: 'a'.repeat(40_000) } },
    ];
    for (const refusal of refusals) {
      const { status = 0 } = await ask('POST', input, refusal);
      expect(status, JSON.stringify(refusal).slice(0, 90)).toBeGreaterThanOrEqual(400);
    }
    expect(send).not.toHaveBeenCalled();
    send.mockRestore();
  });

  it('wait for a change, and stop at once when locked', async () => {
    const headers = { cookie };
    const { stamp } = (await ask('GET', '/api/terminals/agent', { headers })).body;
    const watch = () => ask('GET', `/api/terminals/agent?after=${stamp}`, { headers });
    const changed = watch();
    await ask('POST', '/api/terminals/agent/input', { headers, body: { text: '1' } });
    expect((await changed).body['stamp']).not.toBe(stamp);
    const next = (await ask('GET', '/api/terminals/agent', { headers })).body['stamp'];
    const waiting = ask('GET', `/api/terminals/agent?after=${next}`, { headers });
    const closed = await ask('POST', '/api/lock/close', { headers, body: {} });
    expect(closed.cookie).toContain('Max-Age=0');
    expect((await waiting).status).toBe(401);
    expect((await ask('POST', input, { headers, ...typed })).status).toBe(401);
  });
});
