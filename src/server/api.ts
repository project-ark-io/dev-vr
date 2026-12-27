import type { PullRequestReply, PullRequestsReply, WorkspaceReply } from '../model/api.ts';
import type { Workspace } from '../workspace/open.ts';

const pullRequestLimit = 50;
const readTimeoutMs = 10_000;

export interface ApiReply {
  status: number;
  body: WorkspaceReply | PullRequestsReply | PullRequestReply | { error: string };
}

const notFound: ApiReply = { status: 404, body: { error: 'Not found' } };

/** Answers one read. Source errors become a plain message, since their text can hold private data. */
export async function answer(
  workspace: Workspace,
  path: string,
  timeoutMs = readTimeoutMs,
): Promise<ApiReply> {
  try {
    return await withTimeout(route(workspace, path), timeoutMs);
  } catch {
    return { status: 502, body: { error: 'The source could not be read' } };
  }
}

async function route(workspace: Workspace, path: string): Promise<ApiReply> {
  const workspaceId = workspace.id;
  const repos = await workspace.codeHost.listRepos();
  if (path === '/api/workspace') {
    return { status: 200, body: { workspaceId, name: workspace.name, repos } };
  }
  const match = /^\/api\/repos\/([^/]+)\/pull-requests(?:\/([1-9]\d{0,8}))?$/.exec(path);
  const repoId = decode(match?.[1]);
  if (!repoId || !repos.some((repo) => repo.id === repoId)) return notFound;

  if (!match?.[2]) {
    const page = await workspace.codeHost.listPullRequests(repoId, pullRequestLimit);
    return { status: 200, body: { workspaceId, ...page } };
  }
  const detail = await workspace.codeHost.readPullRequest(repoId, Number(match[2]));
  return detail ? { status: 200, body: { workspaceId, detail } } : notFound;
}

function decode(part: string | undefined): string | null {
  try {
    return part ? decodeURIComponent(part) : null;
  } catch {
    return null;
  }
}

async function withTimeout<T>(work: Promise<T>, milliseconds: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), milliseconds);
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}
