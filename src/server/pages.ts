import { readFile, readdir } from 'node:fs/promises';
import type { Server } from 'node:http';
import { extname, join } from 'node:path';
import type { Fallback } from './app.ts';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** Addresses that are easier to type than their files. */
const names: Record<string, string> = { '/': '/index.html', '/approve': '/approve.html' };

export const pageHeaders = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'permissions-policy': 'xr-spatial-tracking=(self), camera=(), microphone=(), geolocation=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

/** Reads the built app once at startup and serves exactly those files. */
export async function builtPages(folder: string): Promise<Fallback> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = new Map<string, { type: string; body: Buffer }>();
  for (const entry of entries.filter((item) => item.isFile())) {
    const file = join(entry.parentPath, entry.name);
    const type = types[extname(entry.name)] ?? 'application/octet-stream';
    files.set(file.slice(join(folder).length).replace(/^\/?/, '/'), {
      type,
      body: await readFile(file),
    });
  }
  return (request, response) => {
    const path = (request.url ?? '/').split('?')[0] ?? '/';
    const file = files.get(names[path] ?? path);
    if (!file) return void response.writeHead(404, pageHeaders).end('Not found');
    response.writeHead(200, { ...pageHeaders, 'content-type': file.type });
    response.end(request.method === 'HEAD' ? undefined : file.body);
  };
}

/** Development pages, reloaded as files change. */
export async function devPages(
  root: string,
  reloads: Server,
  address: string | null,
): Promise<Fallback> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root,
    server: {
      middlewareMode: true,
      hmr: { server: reloads },
      allowedHosts: address ? [address] : [],
    },
  });
  return (request, response) => vite.middlewares(request, response);
}
