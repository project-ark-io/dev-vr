import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import type { Workspace } from '../workspace/open.ts';
import { answer } from './api.ts';

const localNames = new Set(['localhost', '127.0.0.1', '[::1]']);

export type Fallback = (request: IncomingMessage, response: ServerResponse) => void;

export function createApp(
  workspace: Workspace,
  pages: Fallback,
  address: string | null = null,
): RequestListener {
  return (request, response) => {
    if (!isAllowed(request, address)) return sendJson(response, 403, { error: 'Not allowed' });
    const path = (request.url ?? '/').split('?')[0] ?? '/';
    if (!path.startsWith('/api/')) return pages(request, response);
    if (request.method !== 'GET') return sendJson(response, 405, { error: 'Read-only' });
    void answer(workspace, path).then(({ status, body }) => sendJson(response, status, body));
  };
}

/**
 * The app has no login of its own. This computer may connect, and so may one address behind a gateway
 * that signs people in and names them in X-Gateway-User. Checking the Host header stops another
 * website from reaching the server by pointing its own name at 127.0.0.1.
 */
function isAllowed(request: IncomingMessage, address: string | null): boolean {
  const { host = '' } = request.headers;
  const known =
    localNames.has(host.replace(/:\d+$/, '')) ||
    (address !== null && host === address && Boolean(request.headers['x-gateway-user']));
  const site = request.headers['sec-fetch-site'];
  const fromElsewhere = site === 'cross-site' || site === 'same-site';
  return known && !(fromElsewhere && request.headers['sec-fetch-mode'] !== 'navigate');
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(body));
}
