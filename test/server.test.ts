import { request, createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { servicesReply } from '../src/model/api.ts';
import { answer } from '../src/server/api.ts';
import { createApp, type Fallback } from '../src/server/app.ts';
import { readOptions } from '../src/server/options.ts';
import { KeyFile } from '../src/server/terminals/key-file.ts';
import { Lock } from '../src/server/terminals/lock.ts';
import { TerminalRoutes } from '../src/server/terminals/routes.ts';
import { loadWorkspace } from '../src/workspace/config.ts';
import { openWorkspace } from '../src/workspace/open.ts';

const workspace = openWorkspace(await loadWorkspace('samples/workspace'));
let server: Server;

beforeAll(async () => {
  const pages: Fallback = (_request, response) => response.end('page');
  const file = new KeyFile(mkdtempSync(join(tmpdir(), 'dev-vr-keys-')));
  const terminals = new TerminalRoutes({ terminals: null, lock: new Lock(file), file });
  const address = 'vr.lab.example.com';
  server = createServer(createApp({ workspace, pages, terminals, address }));
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
});
afterAll(() => server.close());

function status(path: string, headers: Record<string, string> = {}, method = 'GET') {
  const { port } = server.address() as AddressInfo;
  return new Promise<number | undefined>((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, path, headers, method }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    sent.on('error', reject).end();
  });
}

describe('local server', () => {
  it('answers this computer', async () => {
    expect(await status('/api/workspace')).toBe(200);
    expect(await status('/')).toBe(200);
  });

  it('refuses a website that points its own name at this computer', async () => {
    expect(await status('/api/workspace', { host: 'evil.example' })).toBe(403);
  });

  it('refuses a request sent by a page on another site', async () => {
    const headers = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors' };
    expect(await status('/api/workspace', headers)).toBe(403);
  });

  it('answers its gateway address only for someone who is signed in', async () => {
    const user = { 'x-gateway-user': 'owner@example.com' };
    expect(await status('/api/workspace', { host: 'vr.lab.example.com', ...user })).toBe(200);
    expect(await status('/api/workspace', { host: 'vr.lab.example.com' })).toBe(403);
    expect(await status('/api/workspace', { host: 'other.lab.example.com', ...user })).toBe(403);
  });

  it('takes one exact address, and none by default', () => {
    expect(readOptions([]).address).toBeNull();
    expect(readOptions(['--address', 'vr.lab.example.com']).address).toBe('vr.lab.example.com');
    for (const address of ['*.example.com', '.example.com', 'vr', 'https://vr.example.com']) {
      expect(() => readOptions(['--address', address])).toThrow('--address');
    }
  });

  it('refuses anything but reads', async () => {
    expect(await status('/api/workspace', {}, 'POST')).toBe(405);
  });
});

describe('api', () => {
  it('reports one unreachable repo without failing the others', async () => {
    const failed = await answer(workspace, '/api/repos/old-reports/pull-requests');
    expect(failed).toEqual({ status: 502, body: { error: 'The source could not be read' } });
    expect((await answer(workspace, '/api/repos/storefront/pull-requests')).status).toBe(200);
  });

  it('returns 404 for unknown repos, pull requests and malformed paths', async () => {
    const paths = ['nope/pull-requests', 'storefront/pull-requests/9999', '%E0%A4%A/pull-requests'];
    for (const path of paths) {
      expect((await answer(workspace, `/api/repos/${path}`)).status).toBe(404);
    }
  });

  it('still lists other services when one cloud is down or slow', async () => {
    const [first, second] = workspace.clouds;
    if (!first || !second) throw new Error('The sample needs two clouds');
    const down = { ...second.adapter, listServices: () => Promise.reject(new Error('secret')) };
    const slow = { ...down, listServices: () => new Promise<never>(() => {}) };
    for (const adapter of [down, slow]) {
      const listConnections = async () => [];
      const clouds = [first, { id: second.id, adapter: { ...adapter, listConnections } }];
      const { status, body } = await answer({ ...workspace, clouds }, '/api/services', 20);
      const { services, connections, unreachable } = servicesReply.parse(body);
      expect(status).toBe(200);
      expect(unreachable).toEqual([second.id]);
      expect(new Set(services.map((service) => service.cloudId))).toEqual(new Set([first.id]));
      const ids = services.map((service) => service.id);
      for (const { from, to } of connections)
        expect(ids).toEqual(expect.arrayContaining([from, to]));
    }
  });

  it('gives up on a source that never answers', async () => {
    const codeHost = Object.create(workspace.codeHost) as typeof workspace.codeHost;
    codeHost.listRepos = () => new Promise(() => {});
    expect((await answer({ ...workspace, codeHost }, '/api/workspace', 5)).status).toBe(502);
  });
});
