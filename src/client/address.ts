import type { OpenPullRequest } from './data/store.ts';

/** The page address says which pull request is open, so refresh, Back and shared links work. */
export function readAddress(hash: string): OpenPullRequest | null {
  const match = /^#\/([^/]+)\/([1-9]\d{0,8})$/.exec(hash);
  if (!match?.[1] || !match[2]) return null;
  try {
    return { repoId: decodeURIComponent(match[1]), number: Number(match[2]) };
  } catch {
    return null;
  }
}

export function writeAddress(open: OpenPullRequest | null): string {
  return open ? `#/${encodeURIComponent(open.repoId)}/${open.number}` : '#/';
}
