import { expect, it } from 'vitest';
import type { Run } from '../src/adapters/command.ts';
import { GitHub } from '../src/adapters/github/code-host.ts';
import { codeHostContract } from './contract/code-host.ts';

const node = (number: number) => ({
  id: `PR_${number}`,
  number,
  title: `Change ${number}`,
  author: number === 2 ? null : { login: 'sam' },
  headRefName: 'topic',
  isDraft: false,
  updatedAt: '2026-01-05T12:00:00Z',
  reviewDecision: number === 1 ? null : 'REVIEW_REQUIRED',
  mergeable: 'MERGEABLE',
  additions: 1,
  deletions: 0,
  changedFiles: 1,
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
});
const run = (sha: string, start: string, end: string) => ({
  head_sha: sha,
  conclusion: 'success',
  run_started_at: `2026-01-05T${start}:00Z`,
  updated_at: end,
});
const runs = [
  run('ccccccc', '12:00', '2026-01-05T12:05:00Z'),
  run('bbbbbbb', '11:00', '2026-01-05T11:05:00Z'),
  // GitHub moved this one's end when it deleted old logs.
  run('aaaaaaa', '09:00', '2026-03-01T00:00:00Z'),
];

/** Answers like the `gh` command, from made-up data. */
const fake: Run = async (_program, args) => {
  const value = (name: string) =>
    args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const query = value('query');
  const path = args[3] ?? '';
  if (query) {
    if (value('repo') !== 'shop') throw new Error('Could not resolve to a Repository');
    if (query.includes('history')) {
      const target = { history: { totalCount: 4 } };
      return JSON.stringify({ data: { repository: { defaultBranchRef: { target } } } });
    }
    if (query.includes('pullRequests(')) {
      const nodes = [node(1), node(2)].slice(0, Number(value('limit')));
      const pageInfo = { hasNextPage: nodes.length < 2 };
      return JSON.stringify({ data: { repository: { pullRequests: { pageInfo, nodes } } } });
    }
    const pullRequest = value('number') === '1' && {
      ...node(1),
      body: 'Why',
      comments: { nodes: [{ author: { login: 'robin' }, body: 'Nice' }] },
      reviewThreads: {
        nodes: [{ path: 'a.ts', comments: { nodes: [{ author: null, body: 'Why?' }] } }],
      },
    };
    return JSON.stringify({ data: { repository: { pullRequest: pullRequest || null } } });
  }
  if (path.includes('/files')) {
    const file = { filename: 'a.ts', status: 'changed', additions: 1, deletions: 0 };
    return JSON.stringify([file]);
  }
  if (path.includes('/check-runs')) {
    const check = { name: 'test', status: 'completed', conclusion: 'timed_out' };
    return JSON.stringify({ check_runs: [check] });
  }
  if (path.includes('/workflows/release.yml/')) return JSON.stringify({ workflow_runs: runs });
  if (path.includes('/workflows/')) return JSON.stringify({ workflow_runs: [] });
  if (path.includes('/compare/')) return JSON.stringify({ ahead_by: 7 });
  throw new Error('Not Found');
};
const repos = [{ id: 'shop', name: 'Shop' }];
const open = (runCommand = fake) => new GitHub({ owner: 'example', repos }, runCommand);

codeHostContract('GitHub', open, 'shop');

it('reads a pull request without calling a failed check or missing author fine', async () => {
  const detail = await open().readPullRequest('shop', 1);
  expect(detail?.pullRequest).toMatchObject({ checks: 'passing', review: 'not-required' });
  expect(detail?.checkRuns).toEqual([{ name: 'test', state: 'failing' }]);
  expect(detail?.files[0]).toMatchObject({ change: 'modified', patch: null });
  expect(detail?.comments[1]).toEqual({ author: 'deleted account', body: 'Why?', path: 'a.ts' });
});

it('names the run that was under way when the service changed, or nothing', async () => {
  const shipped = (time: string) =>
    open().findShipped('shop', 'release.yml', `2026-01-05T${time}:00Z`);
  expect(await shipped('12:04')).toBe('ccccccc');
  expect(await shipped('11:03')).toBe('bbbbbbb');
  expect(await shipped('12:30')).toBeNull();
  expect(await shipped('09:03')).toBe('aaaaaaa');
  expect(await shipped('10:30')).toBeNull();
  expect(await shipped('08:00')).toBeNull();
});

it('counts from the commit when there is one, and only ever reads', async () => {
  const calls: string[][] = [];
  const github = open((program, args) => {
    calls.push([program, ...args]);
    return fake(program, args);
  });
  const at = '2026-01-05T12:00:00Z';
  expect(await github.countSince('shop', { commit: 'ccccccc', at })).toBe(7);
  expect(await github.countSince('shop', { commit: null, at })).toBe(4);
  await github.countSince('shop', { commit: null, at, folder: 'rules' });
  expect(calls.at(-1)).toContain('folder=rules');
  await github.readPullRequest('shop', 1);
  for (const [program, , kind, method] of calls) {
    expect(program).toBe('gh');
    expect(kind === 'graphql' || method === 'GET').toBe(true);
  }
  expect(calls.flat().join(' ')).not.toContain('mutation');
});
