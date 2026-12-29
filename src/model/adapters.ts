import type { Agent, Connection, PullRequest, PullRequestDetail, Repo, Service } from './schema.ts';

export interface PullRequestPage {
  pullRequests: PullRequest[];
  truncated: boolean;
}

/** Every method only reads. Actions that change something will get their own interface. */
export interface CodeHostAdapter {
  listRepos(): Promise<Repo[]>;
  listPullRequests(repoId: string, limit: number): Promise<PullRequestPage>;
  /** Null when the pull request does not exist. */
  readPullRequest(repoId: string, number: number): Promise<PullRequestDetail | null>;
  /** The commit a pipeline was shipping at that moment, or null when no run covers it. */
  findShipped(repoId: string, pipeline: string, at: string): Promise<string | null>;
  /**
   * Commits on the main branch after this commit. Without a commit, those made after this time,
   * and only in this folder when one is given.
   */
  countSince(
    repoId: string,
    since: { commit: string | null; at: string; folder?: string | undefined },
  ): Promise<number>;
}

export interface CloudAdapter {
  listServices(): Promise<Service[]>;
  listConnections(): Promise<Connection[]>;
}

export interface AgentAdapter {
  listAgents(): Promise<Agent[]>;
}
