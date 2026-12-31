import type {
  DeploysReply,
  PullRequestsReply,
  ServicesReply,
  WorkspaceReply,
} from '../../model/api.ts';
import type { PullRequestDetail } from '../../model/schema.ts';
import type { Source } from './source.ts';

export type Load<T> = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; value: T };

export interface OpenPullRequest {
  repoId: string;
  number: number;
}

/** Where the viewer is: the map, a system, one of its repos or services, or a pull request. */
export interface Spot {
  systemId: string | null;
  repoId: string | null;
  serviceId: string | null;
  pullRequest: OpenPullRequest | null;
  /** The list of terminals, or one of them. */
  terminals: { id: string | null } | null;
  /** The list of what needs tending, or something opened from it. */
  tending: boolean;
}

export const home: Spot = {
  systemId: null,
  repoId: null,
  serviceId: null,
  pullRequest: null,
  terminals: null,
  tending: false,
};

export type Change =
  | { kind: 'workspace' }
  | { kind: 'services' }
  | { kind: 'deploys' }
  | { kind: 'repo'; repoId: string }
  | { kind: 'detail' }
  | { kind: 'open' };

const loading = { status: 'loading' } as const;
const failed = { status: 'failed' } as const;

/** Holds one workspace. If the server switches to another, everything from the old one is dropped. */
export class WorkspaceStore {
  workspace: Load<WorkspaceReply> = loading;
  readonly pullRequests = new Map<string, Load<PullRequestsReply>>();
  detail: Load<PullRequestDetail> = loading;
  services: Load<ServicesReply> = loading;
  deploys: Load<DeploysReply> = loading;
  spot: Spot = home;
  /** When everything was last read, if a refresh has failed since. What shows is that old. */
  staleSince: number | null = null;

  readonly #source: Source;
  readonly #listeners = new Set<(change: Change) => void>();
  #session = new AbortController();
  #detailRequest = new AbortController();
  #workspaceId: string | null = null;
  #readAt = 0;
  readonly #behind = new Set<string>();

  constructor(source: Source) {
    this.#source = source;
  }

  get open(): OpenPullRequest | null {
    return this.spot.pullRequest;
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
    this.services = loading;
    this.deploys = loading;
    this.detail = loading;
    this.staleSince = null;
    this.#behind.clear();
    this.#readAt = Date.now();
    this.#tell({ kind: 'workspace' });
    const reply = await settle(this.#source.workspace(signal));
    if (signal.aborted) return;
    this.workspace = reply;
    if (reply.status === 'ready') this.#useWorkspace(reply.value);
    this.#tell({ kind: 'workspace' });
    if (reply.status !== 'ready') return;
    await Promise.all([
      this.loadServices(),
      this.loadDeploys(),
      ...reply.value.repos.map((repo) => this.loadRepo(repo.id)),
      this.open ? this.#loadDetail(this.open) : undefined,
    ]);
  }

  async loadServices(): Promise<void> {
    const { signal } = this.#session;
    this.services = loading;
    this.#tell({ kind: 'services' });
    const reply = await settle(this.#source.services(signal));
    if (signal.aborted || this.#switched(reply)) return;
    this.services = reply;
    this.#tell({ kind: 'services' });
  }

  async loadDeploys(): Promise<void> {
    const { signal } = this.#session;
    this.deploys = loading;
    this.#tell({ kind: 'deploys' });
    const reply = await settle(this.#source.deploys(signal));
    if (signal.aborted || this.#switched(reply)) return;
    this.deploys = reply;
    this.#tell({ kind: 'deploys' });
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

  /** Reads again without clearing the screen. A part that fails keeps what it had. */
  async refreshServices(): Promise<void> {
    const { signal } = this.#session;
    const reply = await settle(this.#source.services(signal));
    if (signal.aborted || this.#switched(reply)) return;
    const before = this.services;
    // A cloud that stops answering must not take its services off the map.
    const lost =
      reply.status === 'ready' &&
      before.status === 'ready' &&
      reply.value.unreachable.some((id) => !before.value.unreachable.includes(id));
    const latest = lost ? failed : reply;
    this.#replace({ kind: 'services' }, before, latest, (value) => (this.services = value));
  }

  async refreshCode(): Promise<void> {
    const { signal } = this.#session;
    const deploys = async () => {
      const reply = await settle(this.#source.deploys(signal));
      if (signal.aborted || this.#switched(reply)) return;
      this.#replace({ kind: 'deploys' }, this.deploys, reply, (value) => (this.deploys = value));
    };
    const repo = async (repoId: string) => {
      const reply = await settle(this.#source.pullRequests(repoId, signal));
      if (signal.aborted || this.#switched(reply)) return;
      const before = this.pullRequests.get(repoId) ?? loading;
      const use = (value: typeof before) => this.pullRequests.set(repoId, value);
      this.#replace({ kind: 'repo', repoId }, before, reply, use);
    };
    await Promise.all([deploys(), ...[...this.pullRequests.keys()].map(repo)]);
  }

  /** Uses a newer reply if it differs, and keeps track of how old the oldest part is. */
  #replace<T>(change: Change, before: Load<T>, reply: Load<T>, use: (value: Load<T>) => void) {
    const part = JSON.stringify(change);
    const wasStale = this.staleSince;
    if (reply.status === 'ready') this.#behind.delete(part);
    else if (before.status === 'ready') this.#behind.add(part);
    if (this.#behind.size === 0) [this.#readAt, this.staleSince] = [Date.now(), null];
    else this.staleSince ??= this.#readAt;
    const isNew = reply.status === 'ready' && JSON.stringify(before) !== JSON.stringify(reply);
    if (isNew) use(reply);
    if (isNew || wasStale !== this.staleSince) this.#tell(change);
  }

  /** Opens or closes a pull request without leaving the system it was opened from. */
  async show(pullRequest: OpenPullRequest | null): Promise<void> {
    await this.go({ ...this.spot, pullRequest });
  }

  async go(spot: Spot): Promise<void> {
    const before = this.spot;
    this.spot = spot;
    const { pullRequest: open } = spot;
    if (
      open?.repoId === before.pullRequest?.repoId &&
      open?.number === before.pullRequest?.number
    ) {
      const moved =
        spot.systemId !== before.systemId ||
        spot.serviceId !== before.serviceId ||
        spot.repoId !== before.repoId ||
        spot.tending !== before.tending ||
        spot.terminals?.id !== before.terminals?.id;
      if (moved) this.#tell({ kind: 'open' });
      return;
    }
    this.#detailRequest.abort();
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
    if (this.#workspaceId !== null && this.#workspaceId !== workspaceId) this.spot = home;
    this.#workspaceId = workspaceId;
  }

  /** A reply from another workspace means the server was restarted with it, so start again. */
  #switched(reply: Load<{ workspaceId: string }>): boolean {
    if (reply.status !== 'ready' || reply.value.workspaceId === this.#workspaceId) return false;
    this.spot = home;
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
