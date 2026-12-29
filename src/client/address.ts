import { home, type Spot } from './data/store.ts';

/** The page address says what is open, so refresh, Back and shared links work. */
export function readAddress(hash: string): Spot {
  const [start, kind, ...parts] = hash.split('/');
  if (start !== '#') return home;
  const [first, second, ...extra] = parts.map(decode);
  if (!first || second === null || extra.length > 0) return home;
  if (kind === 'system') return { ...home, systemId: first, serviceId: second ?? null };
  if (kind !== 'pr' || !second || !/^[1-9]\d{0,8}$/.test(second)) return home;
  return { ...home, pullRequest: { repoId: first, number: Number(second) } };
}

export function writeAddress({ systemId, serviceId, pullRequest }: Spot): string {
  const parts = pullRequest
    ? ['pr', pullRequest.repoId, String(pullRequest.number)]
    : systemId
      ? ['system', systemId, ...(serviceId ? [serviceId] : [])]
      : [''];
  return `#/${parts.map(encodeURIComponent).join('/')}`;
}

/** Null when it is not a valid address. */
function decode(part: string): string | null {
  try {
    return decodeURIComponent(part) || null;
  } catch {
    return null;
  }
}
