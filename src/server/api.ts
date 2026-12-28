import type {
  PullRequestReply,
  PullRequestsReply,
  ServicesReply,
  WorkspaceReply,
} from '../model/api.ts';
import type { Workspace } from '../workspace/open.ts';

const pullRequestLimit = 50;
const readTimeoutMs = 10_000;

export interface ApiReply {
  status: number;
  body: WorkspaceReply | ServicesReply | PullRequestsReply | PullRequestReply | { error: string };
}

const notFound: ApiReply = { status: 404, body: { error: 'Not found' } };

/** Answers one read. Source errors become a plain message, since their text can hold private data. */
export async function answer(
  workspace: Workspace,
  path: string,
  timeoutMs = readTimeoutMs,
): Promise<ApiReply> {
  try {
    if (path === '/api/services') {
      return { status: 200, body: await readServices(workspace, timeoutMs) };
    }
    return await withTimeout(route(workspace, path), timeoutMs);
  } catch {
    return { status: 502, body: { error: 'The source could not be read' } };
  }
}

async function route(workspace: Workspace, path: string): Promise<ApiReply> {
  const workspaceId = workspace.id;
  const repos = await workspace.codeHost.listRepos();
  if (path === '/api/workspace') {
    return {
      status: 200,
      body: { workspaceId, name: workspace.name, repos, systems: workspace.systems },
    };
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

/** Each cloud is read on its own, so one that is slow or down never hides the others. */
async function readServices(workspace: Workspace, timeoutMs: number): Promise<ServicesReply> {
  const replies = await Promise.all(
    workspace.clouds.map(async ({ id, adapter }) => {
      const read = Promise.all([adapter.listServices(), adapter.listConnections()]);
      return { id, read: await withTimeout(read, timeoutMs).catch(() => null) };
    }),
  );
  const services = replies.flatMap(({ read }) => read?.[0] ?? []);
  const known = new Set(services.map((service) => service.id));
  const connections = [...replies.flatMap(({ read }) => read?.[1] ?? []), ...workspace.connections];
  return {
    workspaceId: workspace.id,
    services,
    connections: connections.filter(({ from, to }) => known.has(from) && known.has(to)),
    unreachable: replies.filter(({ read }) => !read).map(({ id }) => id),
  };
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
