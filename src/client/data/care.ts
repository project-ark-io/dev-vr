import type { Repo, Service } from '../../model/schema.ts';
import { deploysOf } from './shipping.ts';
import type { WorkspaceStore } from './store.ts';

/** How well something is being looked after. `dormant` means it isn't known, never that it's fine. */
export type Care = 'thriving' | 'dormant' | 'wilting' | 'rotting';

const worstFirst: Care[] = ['rotting', 'wilting', 'dormant', 'thriving'];
const byHealth: Record<Service['health'], Care> = {
  healthy: 'thriving',
  degraded: 'wilting',
  down: 'rotting',
  unknown: 'dormant',
};

/** Commits not shipped yet, and days since anyone touched an open pull request. */
export const neglect = {
  commits: { wilting: 5, rotting: 20 },
  days: { wilting: 14, rotting: 42 },
};
const dayMs = 24 * 60 * 60_000;

export const serviceCare = ({ health }: Pick<Service, 'health'>): Care => byHealth[health];

const judge = (amount: number, { wilting, rotting }: { wilting: number; rotting: number }): Care =>
  amount >= rotting ? 'rotting' : amount >= wilting ? 'wilting' : 'thriving';

type Known = Pick<WorkspaceStore, 'deploys' | 'pullRequests'>;

export const daysUntouched = (updatedAt: string, now: number) =>
  Math.floor((now - Date.parse(updatedAt)) / dayMs);

/** The worst of what is waiting to ship and what is waiting for a person. */
export function repoCare(
  { id }: Pick<Repo, 'id'>,
  { deploys, pullRequests }: Known,
  now = Date.now(),
): Care {
  const signs: Care[] = [];
  if (deploys.status !== 'ready') signs.push('dormant');
  for (const { waiting } of deploysOf(deploys, id)) {
    signs.push(waiting === null ? 'dormant' : judge(waiting, neglect.commits));
  }
  const pulls = pullRequests.get(id);
  if (pulls?.status !== 'ready') signs.push('dormant');
  else {
    for (const { updatedAt } of pulls.value.pullRequests) {
      signs.push(judge(daysUntouched(updatedAt, now), neglect.days));
    }
  }
  return worstFirst.find((care) => signs.includes(care)) ?? 'thriving';
}

export const worstCareFirst = (all: Care[]): Care[] =>
  all.toSorted((a, b) => worstFirst.indexOf(a) - worstFirst.indexOf(b));
