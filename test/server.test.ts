import { request, createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { answer } from '../src/server/api.ts';
import { createApp } from '../src/server/app.ts';
import { loadWorkspace } from '../src/workspace/config.ts';
import { openWorkspace } from '../src/workspace/open.ts';

const workspace = openWorkspace(await loadWorkspace('samples/workspace'));
let server: Server;

beforeAll(async () => {
  server = createServer(createApp(workspace, (_request, response) => response.end('page')));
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

  it('gives up on a source that never answers', async () => {
    const codeHost = Object.create(workspace.codeHost) as typeof workspace.codeHost;
    codeHost.listRepos = () => new Promise(() => {});
    expect((await answer({ ...workspace, codeHost }, '/api/workspace', 5)).status).toBe(502);
  });
});
