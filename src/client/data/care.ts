import type { Repo, Service } from '../../model/schema.ts';
import { commits, deploysOf } from './shipping.ts';
import type { WorkspaceStore } from './store.ts';

/** How well something is being looked after. `dormant` means it isn't known, never that it's fine. */
export type Care = 'thriving' | 'dormant' | 'wilting' | 'rotting';

/** One reason something isn't thriving. A plant looks as bad as its worst one. */
export interface Need {
  care: Exclude<Care, 'thriving'>;
  /** The part that matters most comes first, since labels cut off the end. */
  text: string;
  /** The pull request to look at, when that's what it is about. */
  pullRequest?: number;
}

const worstFirst: Care[] = ['rotting', 'wilting', 'dormant', 'thriving'];
const byCare = (a: Care, b: Care) => worstFirst.indexOf(a) - worstFirst.indexOf(b);

/** Commits not shipped yet, and days since anyone touched an open pull request. */
export const neglect = {
  commits: { wilting: 5, rotting: 20 },
  days: { wilting: 14, rotting: 42 },
};
const dayMs = 24 * 60 * 60_000;
const whole = new Intl.NumberFormat('en-US');

type Limits = Record<'wilting' | 'rotting', number>;
const judge = (amount: number, { wilting, rotting }: Limits) =>
  amount >= rotting ? 'rotting' : amount >= wilting ? 'wilting' : null;

type Known = Pick<WorkspaceStore, 'deploys' | 'pullRequests'>;

export const daysUntouched = (updatedAt: string, now: number) =>
  Math.floor((now - Date.parse(updatedAt)) / dayMs);

export const worstNeedFirst = <N extends Need>(needs: N[]): N[] =>
  needs.toSorted((a, b) => byCare(a.care, b.care));
export const worstCareFirst = (all: Care[]): Care[] => all.toSorted(byCare);
export const isNeglected = ({ care }: Need): boolean => care !== 'dormant';

export function serviceNeeds({ health, activity }: Pick<Service, 'health' | 'activity'>): Need[] {
  if (health === 'healthy') return [];
  if (health === 'unknown') return [{ care: 'dormant', text: "Health couldn't be checked" }];
  const failed = activity?.errors;
  const text = health === 'down' ? 'Down' : 'Degraded';
  const more = failed ? ` · ${whole.format(failed)} failed in the last day` : '';
  return [{ care: health === 'down' ? 'rotting' : 'wilting', text: text + more }];
}

/** What is waiting to ship and what is waiting for a person, worst first. */
export function repoNeeds(
  { id }: Pick<Repo, 'id'>,
  { deploys, pullRequests }: Known,
  now = Date.now(),
): Need[] {
  const needs: Need[] = [];
  const unknown = (text: string) => needs.push({ care: 'dormant', text });
  if (deploys.status === 'loading') unknown('Checking what shipped…');
  if (deploys.status === 'failed') unknown("Couldn't check what shipped");
  const waiting = deploysOf(deploys, id).map((deploy) => deploy.waiting);
  if (waiting.includes(null)) unknown("What is waiting to ship isn't known");
  const most = Math.max(0, ...waiting.map((count) => count ?? 0));
  const shipping = judge(most, neglect.commits);
  if (shipping) needs.push({ care: shipping, text: `${commits(most)} waiting to ship` });
  const pulls = pullRequests.get(id);
  if (pulls?.status === 'failed') unknown("Couldn't check pull requests");
  else if (pulls?.status !== 'ready') unknown('Checking pull requests…');
  else {
    const oldest = pulls.value.pullRequests.toSorted((a, b) =>
      a.updatedAt.localeCompare(b.updatedAt),
    );
    for (const { updatedAt, title, number } of oldest) {
      const days = daysUntouched(updatedAt, now);
      const care = judge(days, neglect.days);
      const text = `Untouched for ${days} days: ${title}`;
      if (care) needs.push({ care, text, pullRequest: number });
    }
  }
  return worstNeedFirst(needs);
}

const careOf = (needs: Need[]): Care => worstNeedFirst(needs)[0]?.care ?? 'thriving';
export const serviceCare = (service: Pick<Service, 'health' | 'activity'>): Care =>
  careOf(serviceNeeds(service));
export const repoCare = (repo: Pick<Repo, 'id'>, known: Known, now?: number): Care =>
  careOf(repoNeeds(repo, known, now));
