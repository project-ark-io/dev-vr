import type { ChangedFile, PullRequest } from '../../model/schema.ts';

const topics = [
  'Show order totals in the summary',
  'Retry failed webhook deliveries',
  'Cache the product list for a minute',
  'Fix the date shown on receipts',
  'Move address checks to the server',
  'Remove the old search index',
  'Add keyboard support to the date picker',
  'Limit how many exports run at once',
  'Say why a payment was declined',
  'Speed up the first page load',
];
const startedAt = Date.now();
const authors = ['robin', 'sam', 'agent-blue', 'agent-green'];
const reviews = ['approved', 'approved', 'waiting', 'changes-requested', 'waiting'] as const;
const checks = ['passing', 'passing', 'running', 'passing', 'failing', 'none'] as const;

/** The same input always gives the same item, except that times count back from now. */
export function at<T>(items: readonly T[], index: number): T {
  return items[index % items.length] as T;
}

export function samplePullRequest(repoId: string, repoIndex: number, index: number): PullRequest {
  const seed = repoIndex * 7 + index * 3;
  const number = 100 + index;
  const lines = index === 0 ? 2000 : 12 + ((seed * 13) % 240);
  // A few that everyone forgot about.
  const forgotten = seed % 17 === 12 ? 25 * 1440 : seed % 29 === 23 ? 50 * 1440 : 0;
  const minutesAgo = forgotten + ((seed * 97) % 9000);
  return {
    id: `${repoId}/${number}`,
    repoId,
    number,
    title: at(topics, seed),
    author: at(authors, seed),
    branch: `change-${number}`,
    draft: seed % 9 === 8,
    updatedAt: new Date(startedAt - minutesAgo * 60_000).toISOString(),
    checks: at(checks, seed),
    review: at(reviews, seed),
    merge: seed % 11 === 10 ? 'conflicts' : 'clean',
    additions: lines,
    deletions: Math.floor(lines / 4),
    changedFiles: 3,
  };
}

function samplePatch(additions: number, deletions: number, seed: number): string {
  const lines = [`@@ -1,${deletions + 2} +1,${additions + 2} @@ export function total() {`];
  lines.push(' import { format } from "./format";', ' ');
  for (let line = 0; line < deletions; line++) {
    lines.push(`-  const oldValue${line} = lookup(items, ${seed + line});`);
  }
  for (let line = 0; line < additions; line++) {
    lines.push(`+  const value${line} = lookup(items, ${seed + line}, { currency: "USD" });`);
  }
  return lines.join('\n');
}

/** A patch file, a binary file without one, and a removed file: the three shapes a viewer meets. */
export function sampleFiles(pullRequest: PullRequest): ChangedFile[] {
  const { additions, deletions, number } = pullRequest;
  return [
    {
      path: 'src/orders/total.ts',
      change: 'modified',
      additions,
      deletions: deletions - 1,
      patch: samplePatch(additions, deletions - 1, number),
    },
    { path: 'assets/receipt.png', change: 'added', additions: 0, deletions: 0, patch: null },
    {
      path: 'src/orders/old-total.ts',
      change: 'removed',
      additions: 0,
      deletions: 1,
      patch: '@@ -1 +0,0 @@\n-export {};',
    },
  ];
}

/** Includes markup and a hidden direction mark on purpose: viewers must show both as plain text. */
export const sampleDescription = [
  'Totals were added up in the browser, so two people could see different numbers.',
  '',
  'This moves the sum to one shared function and adds tests for rounding.',
  '',
  '<script>alert("shown as text")</script> and a hidden mark: \u202Etxet desrever',
].join('\n');
