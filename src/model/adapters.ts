import type {
  Agent,
  Connection,
  Deploy,
  PullRequest,
  PullRequestDetail,
  Repo,
  Service,
} from './schema.ts';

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
}

export interface CloudAdapter {
  listServices(): Promise<Service[]>;
  listConnections(): Promise<Connection[]>;
}

export interface DeployAdapter {
  listDeploys(): Promise<Deploy[]>;
}

export interface AgentAdapter {
  listAgents(): Promise<Agent[]>;
}
