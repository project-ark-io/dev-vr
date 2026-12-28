import { z } from 'zod';
import type { ChangedFile, PullRequest } from '../../model/schema.ts';

const rollup = z.enum(['SUCCESS', 'FAILURE', 'ERROR', 'PENDING', 'EXPECTED']);
const checkStates = {
  SUCCESS: 'passing',
  FAILURE: 'failing',
  ERROR: 'failing',
  PENDING: 'running',
  EXPECTED: 'running',
} as const;
const author = z.object({ login: z.string() }).nullable();

export const pullRequestNode = z.object({
  id: z.string(),
  number: z.number(),
  title: z.string(),
  author,
  headRefName: z.string(),
  isDraft: z.boolean(),
  updatedAt: z.string(),
  reviewDecision: z.enum(['APPROVED', 'CHANGES_REQUESTED', 'REVIEW_REQUIRED']).nullable(),
  mergeable: z.enum(['MERGEABLE', 'CONFLICTING', 'UNKNOWN']),
  additions: z.number(),
  deletions: z.number(),
  changedFiles: z.number(),
  commits: z.object({
    nodes: z.array(
      z.object({ commit: z.object({ statusCheckRollup: z.object({ state: rollup }).nullable() }) }),
    ),
  }),
});

const fields = `id number title author { login } headRefName isDraft updatedAt reviewDecision
  mergeable additions deletions changedFiles
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`;

export const listQuery = `query($owner: String!, $repo: String!, $limit: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequests(states: OPEN, first: $limit, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage } nodes { ${fields} }
    }
  }
}`;
export const listReply = z.object({
  repository: z.object({
    pullRequests: z.object({
      pageInfo: z.object({ hasNextPage: z.boolean() }),
      nodes: z.array(pullRequestNode),
    }),
  }),
});

export const detailQuery = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      ${fields} body
      comments(last: 50) { nodes { author { login } body } }
      reviewThreads(last: 50) { nodes { path comments(first: 10) { nodes { author { login } body } } } }
    }
  }
}`;
const comments = z.object({ nodes: z.array(z.object({ author, body: z.string() })) });
export const detailReply = z.object({
  repository: z.object({
    pullRequest: pullRequestNode
      .extend({
        body: z.string(),
        comments,
        reviewThreads: z.object({ nodes: z.array(z.object({ path: z.string(), comments })) }),
      })
      .nullable(),
  }),
});

export const filesReply = z.array(
  z.object({
    filename: z.string(),
    status: z.string(),
    additions: z.number(),
    deletions: z.number(),
    patch: z.string().optional(),
  }),
);

export const checksReply = z.object({
  check_runs: z.array(
    z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullable() }),
  ),
});

export const runsReply = z.object({
  workflow_runs: z.array(
    z.object({
      head_sha: z.string(),
      conclusion: z.string().nullable(),
      run_started_at: z.string(),
      updated_at: z.string(),
    }),
  ),
});

const reviews = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'changes-requested',
  REVIEW_REQUIRED: 'waiting',
} as const;
const merges = { MERGEABLE: 'clean', CONFLICTING: 'conflicts', UNKNOWN: 'unknown' } as const;

export function toPullRequest(repoId: string, node: z.infer<typeof pullRequestNode>): PullRequest {
  const state = node.commits.nodes[0]?.commit.statusCheckRollup?.state;
  return {
    id: node.id,
    repoId,
    number: node.number,
    title: node.title,
    author: node.author?.login ?? 'deleted account',
    branch: node.headRefName,
    draft: node.isDraft,
    updatedAt: node.updatedAt,
    checks: state ? checkStates[state] : 'none',
    review: node.reviewDecision ? reviews[node.reviewDecision] : 'not-required',
    merge: merges[node.mergeable],
    additions: node.additions,
    deletions: node.deletions,
    changedFiles: node.changedFiles,
  };
}

export function toFile(file: z.infer<typeof filesReply>[number]): ChangedFile {
  const changes = { added: 'added', removed: 'removed', renamed: 'renamed' } as const;
  return {
    path: file.filename,
    change: changes[file.status as keyof typeof changes] ?? 'modified',
    additions: file.additions,
    deletions: file.deletions,
    patch: file.patch ?? null,
  };
}

export function toCheckState({
  status,
  conclusion,
}: {
  status: string;
  conclusion: string | null;
}) {
  if (status !== 'completed') return 'running';
  return ['success', 'neutral', 'skipped'].includes(conclusion ?? '') ? 'passing' : 'failing';
}
