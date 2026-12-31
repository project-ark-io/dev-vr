import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { builtPages } from '../src/server/pages.ts';

const scriptBudget = 220_000;
let folder: string;
let server: Server;
const read = (path: string) =>
  fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'dev-vr-build-'));
  const args = ['vite', 'build', '--logLevel', 'error', '--emptyOutDir', '--outDir', folder];
  execFileSync('npx', args, { env: { ...process.env, NODE_ENV: 'production' } });
  server = createServer(await builtPages(folder));
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
}, 60_000);
afterAll(() => {
  server?.close();
  rmSync(folder, { recursive: true, force: true });
});

it('serves every file the page loads, within the size budget and without the emulator', async () => {
  const page = await read('/');
  expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
  const html = await page.text();
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1] ?? '');
  expect(files.length).toBeGreaterThanOrEqual(2);
  const styles = await (await read(files.find((file) => file.endsWith('.css')) ?? '')).text();
  const font = /url\((\/[^)]+\.woff2)\)/.exec(styles)?.[1] ?? '';
  expect((await read(font)).headers.get('content-type')).toBe('font/woff2');
  for (const file of files) {
    const response = await read(file);
    expect(response.status, file).toBe(200);
    const body = await response.text();
    if (file.endsWith('.js')) expect(gzipSync(body).length).toBeLessThan(scriptBudget);
    expect(body.includes('emulatedHeadset'), `${file} has the emulator`).toBe(false);
  }
});

it('keeps the page for phones small', async () => {
  const html = await (await read('/approve')).text();
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+\.js)"/g)].map((match) => match[1] ?? '');
  expect(files.length).toBeGreaterThan(0);
  const scripts = await Promise.all(files.map(async (file) => (await read(file)).text()));
  expect(gzipSync(scripts.join('')).length).toBeLessThan(40_000);
});

it('serves nothing outside the build', async () => {
  for (const path of ['/package.json', '/../package.json', '/%2e%2e/package.json']) {
    expect((await read(path)).status).toBe(404);
  }
});
