import type { DeploysReply } from '../../model/api.ts';
import type { Deploy, Repo } from '../../model/schema.ts';
import type { Load } from './store.ts';

/** `waiting` has commits that are not live yet. `unknown` is never shown as up to date. */
export type Shipping = 'waiting' | 'current' | 'unknown';

/** Without a recorded version, no newer commits is not proof that everything shipped. */
export function shippingOf({ waiting, commit }: Deploy): Shipping {
  if (waiting === null) return 'unknown';
  if (waiting > 0) return 'waiting';
  return commit ? 'current' : 'unknown';
}

/** Repos with a known destination first, so their wires are short and cross less. */
export function shippersFirst(repos: Repo[], load: Load<DeploysReply>): Repo[] {
  const ships = ({ id }: Repo) => Number(deploysOf(load, id).length > 0);
  return repos.toSorted((a, b) => ships(b) - ships(a));
}

export function worstShipping(deploys: Deploy[]): Shipping {
  const all = deploys.map(shippingOf);
  if (all.includes('waiting')) return 'waiting';
  return all.length > 0 && !all.includes('unknown') ? 'current' : 'unknown';
}

export function deploysOf(load: Load<DeploysReply>, repoId: string): Deploy[] {
  return load.status === 'ready' ? load.value.deploys.filter((d) => d.repoId === repoId) : [];
}

export const commits = (count: number) => `${count} ${count === 1 ? 'commit' : 'commits'}`;

/** For a repo that ships to several places, the one that is furthest behind. */
export function shippingText(load: Load<DeploysReply>, repoId: string): string {
  if (load.status === 'loading') return 'Checking what shipped…';
  if (load.status === 'failed') return "Couldn't check what shipped";
  const deploys = deploysOf(load, repoId);
  if (deploys.length === 0) return 'Shipping not tracked';
  const most = Math.max(0, ...deploys.map(({ waiting }) => waiting ?? 0));
  if (most > 0) return `${commits(most)} since shipping`;
  return worstShipping(deploys) === 'current' ? 'All shipped' : 'Shipping unknown';
}

/** Says plainly when the live version is not recorded, instead of guessing it. */
export function deployText({ commit, finishedAt, waiting }: Deploy): string {
  const version = commit ? `Version ${commit.slice(0, 7)}` : 'Version not recorded';
  const when = finishedAt ? `shipped ${localDate(finishedAt)}` : 'ship date unknown';
  const none = commit ? 'up to date' : 'no commits since';
  const behind =
    waiting === null ? 'waiting unknown' : waiting ? `${commits(waiting)} since` : none;
  return `${version} · ${when} · ${behind}`;
}

/** Year, month and day where the viewer is. */
function localDate(time: string): string {
  const date = new Date(time);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
