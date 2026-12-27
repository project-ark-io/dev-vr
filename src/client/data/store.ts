import type { PullRequestsReply, WorkspaceReply } from '../../model/api.ts';
import type { PullRequestDetail } from '../../model/schema.ts';
import type { Source } from './source.ts';

export type Load<T> = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; value: T };

export interface OpenPullRequest {
  repoId: string;
  number: number;
}

export type Change =
  { kind: 'workspace' } | { kind: 'repo'; repoId: string } | { kind: 'detail' } | { kind: 'open' };

const loading = { status: 'loading' } as const;
const failed = { status: 'failed' } as const;

/** Holds one workspace. If the server switches to another, everything from the old one is dropped. */
export class WorkspaceStore {
  workspace: Load<WorkspaceReply> = loading;
  readonly pullRequests = new Map<string, Load<PullRequestsReply>>();
  detail: Load<PullRequestDetail> = loading;
  open: OpenPullRequest | null = null;

  readonly #source: Source;
  readonly #listeners = new Set<(change: Change) => void>();
  #session = new AbortController();
  #detailRequest = new AbortController();
  #workspaceId: string | null = null;

  constructor(source: Source) {
    this.#source = source;
  }

  subscribe(listener: (change: Change) => void): void {
    this.#listeners.add(listener);
  }

  async load(): Promise<void> {
    this.#session.abort();
    this.#detailRequest.abort();
    this.#session = new AbortController();
    const { signal } = this.#session;
    this.workspace = loading;
    this.pullRequests.clear();
    this.detail = loading;
    this.#tell({ kind: 'workspace' });
    const reply = await settle(this.#source.workspace(signal));
    if (signal.aborted) return;
    this.workspace = reply;
    if (reply.status === 'ready') this.#useWorkspace(reply.value);
    this.#tell({ kind: 'workspace' });
    if (reply.status !== 'ready') return;
    await Promise.all([
      ...reply.value.repos.map((repo) => this.loadRepo(repo.id)),
      this.open ? this.#loadDetail(this.open) : undefined,
    ]);
  }

  async loadRepo(repoId: string): Promise<void> {
    const { signal } = this.#session;
    this.pullRequests.set(repoId, loading);
    this.#tell({ kind: 'repo', repoId });
    const reply = await settle(this.#source.pullRequests(repoId, signal));
    if (signal.aborted || this.#switched(reply)) return;
    this.pullRequests.set(repoId, reply);
    this.#tell({ kind: 'repo', repoId });
  }

  async show(open: OpenPullRequest | null): Promise<void> {
    if (open?.repoId === this.open?.repoId && open?.number === this.open?.number) return;
    this.#detailRequest.abort();
    this.open = open;
    this.detail = loading;
    this.#tell({ kind: 'open' });
    if (open && this.workspace.status === 'ready') await this.#loadDetail(open);
  }

  async retryDetail(): Promise<void> {
    if (this.open) await this.#loadDetail(this.open);
  }

  async #loadDetail({ repoId, number }: OpenPullRequest): Promise<void> {
    this.#detailRequest.abort();
    this.#detailRequest = new AbortController();
    const { signal } = this.#detailRequest;
    this.detail = loading;
    this.#tell({ kind: 'detail' });
    const reply = await settle(this.#source.pullRequest(repoId, number, signal));
    if (signal.aborted || this.#switched(reply)) return;
    this.detail = reply.status === 'ready' ? { ...reply, value: reply.value.detail } : reply;
    this.#tell({ kind: 'detail' });
  }

  #useWorkspace({ workspaceId }: WorkspaceReply): void {
    if (this.#workspaceId !== null && this.#workspaceId !== workspaceId) this.open = null;
    this.#workspaceId = workspaceId;
  }

  /** A reply from another workspace means the server was restarted with it, so start again. */
  #switched(reply: Load<{ workspaceId: string }>): boolean {
    if (reply.status !== 'ready' || reply.value.workspaceId === this.#workspaceId) return false;
    this.open = null;
    void this.load();
    return true;
  }

  #tell(change: Change): void {
    for (const listener of this.#listeners) listener(change);
  }
}

async function settle<T>(work: Promise<T>): Promise<Load<T>> {
  try {
    return { status: 'ready', value: await work };
  } catch {
    return failed;
  }
}
