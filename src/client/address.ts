import { home, type Spot } from './data/store.ts';

/** The page address says what is open, so refresh, Back and shared links work. */
export function readAddress(hash: string): Spot {
  const [start, kind, ...parts] = hash.split('/');
  if (start !== '#') return home;
  if (kind === 'terminals') {
    const [id = null, ...more] = parts.map(decode);
    return more.length > 0 ? home : { ...home, terminals: { id } };
  }
  if (kind === 'tend') return parts.length > 0 ? home : { ...home, tending: true };
  const [first, second, third, ...extra] = parts.map(decode);
  if (!first || second === null || third === null || extra.length > 0) return home;
  if (kind === 'pr' && second && !third && /^[1-9]\d{0,8}$/.test(second)) {
    return { ...home, pullRequest: { repoId: first, number: Number(second) } };
  }
  if (kind !== 'system') return home;
  if (!second) return { ...home, systemId: first };
  if (second === 'repo' && third) return { ...home, systemId: first, repoId: third };
  if (second === 'service' && third) return { ...home, systemId: first, serviceId: third };
  return home;
}

export function writeAddress(spot: Spot): string {
  const { systemId, repoId, serviceId, pullRequest, terminals, tending } = spot;
  if (terminals) return terminals.id ? join('terminals', terminals.id) : join('terminals');
  if (pullRequest) return join('pr', pullRequest.repoId, String(pullRequest.number));
  if (!systemId) return tending ? join('tend') : '#/';
  if (repoId) return join('system', systemId, 'repo', repoId);
  if (serviceId) return join('system', systemId, 'service', serviceId);
  return join('system', systemId);
}

const join = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join('/')}`;

/** Null when it is not a valid address. */
function decode(part: string): string | null {
  try {
    return decodeURIComponent(part) || null;
  } catch {
    return null;
  }
}
