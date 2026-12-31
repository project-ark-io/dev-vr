import type {
  Agent,
  Connection,
  PullRequest,
  PullRequestDetail,
  Repo,
  Screen,
  Service,
  Terminal,
  TerminalInput,
  Stroke,
} from './schema.ts';

export interface PullRequestPage {
  pullRequests: PullRequest[];
  truncated: boolean;
}

/** Every method only reads. The one interface that can act is TerminalAdapter. */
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

/**
 * Reads terminals that are already open, and types into them. The server only calls this after its
 * own lock has been opened; see docs/adr/0002-terminals-behind-a-passkey.md.
 */
export interface TerminalAdapter {
  listTerminals(): Promise<Terminal[]>;
  /** Null when that terminal has closed. */
  readScreen(id: string): Promise<Screen | null>;
  /** False when that terminal has closed. */
  send(id: string, input: TerminalInput): Promise<boolean>;
  /** Live typing, in order. False when that terminal has closed. */
  press(id: string, strokes: Stroke[]): Promise<boolean>;
}
