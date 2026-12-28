import type { PullRequest } from '../../model/schema.ts';

export type Readiness = 'ready' | 'waiting' | 'needs-work';

export const readinessLabels: Record<Readiness, string> = {
  ready: 'Ready to merge',
  waiting: 'In progress',
  'needs-work': 'Needs work',
};
const order: Readiness[] = ['ready', 'waiting', 'needs-work'];

export function readiness(pullRequest: PullRequest): Readiness {
  const { draft, checks, review, merge } = pullRequest;
  if (merge === 'conflicts' || checks === 'failing' || review === 'changes-requested') {
    return 'needs-work';
  }
  const reviewed = review === 'approved' || review === 'not-required';
  const checked = checks === 'passing' || checks === 'none';
  return !draft && checked && reviewed && merge === 'clean' ? 'ready' : 'waiting';
}

/** Ready ones first, then the most recently updated. */
export function byReadiness(pullRequests: PullRequest[]): PullRequest[] {
  const rank = (item: PullRequest) => order.indexOf(readiness(item));
  return pullRequests.toSorted(
    (a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt),
  );
}

const checkText = {
  passing: 'Checks pass',
  failing: 'Checks fail',
  running: 'Checks running',
  none: 'No checks',
};
const reviewText = {
  approved: 'Approved',
  'changes-requested': 'Changes requested',
  waiting: 'Needs review',
  'not-required': 'No review needed',
};
const mergeText = { clean: null, conflicts: 'Conflicts', unknown: 'Merge state unknown' };

export function statusText(pullRequest: PullRequest): string {
  const { draft, checks, review, merge } = pullRequest;
  const parts = [draft ? 'Draft' : null, mergeText[merge], checkText[checks], reviewText[review]];
  return parts.filter(Boolean).join(' · ');
}
