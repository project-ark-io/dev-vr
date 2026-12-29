import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import type { Workspace } from '../workspace/open.ts';
import { answer } from './api.ts';
import { isTerminalPath, type TerminalRoutes } from './terminals/routes.ts';

const localNames = new Set(['localhost', '127.0.0.1', '[::1]']);

export type Fallback = (request: IncomingMessage, response: ServerResponse) => void;

export interface AppParts {
  workspace: Workspace;
  pages: Fallback;
  terminals: TerminalRoutes;
  address?: string | null;
}

export function createApp({
  workspace,
  pages,
  terminals,
  address = null,
}: AppParts): RequestListener {
  return (request, response) => {
    if (!isAllowed(request, address)) return sendJson(response, 403, { error: 'Not allowed' });
    const path = (request.url ?? '/').split('?')[0] ?? '/';
    if (!path.startsWith('/api/')) return pages(request, response);
    if (isTerminalPath(path))
      return void terminals.handle(request, response, userOf(request, address));
    if (request.method !== 'GET') return sendJson(response, 405, { error: 'Read-only' });
    void answer(workspace, path).then(({ status, body }) => sendJson(response, status, body));
  };
}

/**
 * Reading needs no login here; terminals have their own lock. This computer may connect, and so may one address behind a gateway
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

/** Only the gateway's address can name a person. Anything local is this computer's own user. */
function userOf({ headers }: IncomingMessage, address: string | null): string {
  const user = headers['x-gateway-user'];
  return headers.host === address && typeof user === 'string' ? user : 'this computer';
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(body));
}
