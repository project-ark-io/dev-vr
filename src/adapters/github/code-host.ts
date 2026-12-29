import { z } from 'zod';
import type { CodeHostAdapter, PullRequestPage } from '../../model/adapters.ts';
import { repoSchema, type PullRequestDetail, type Repo } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';
import { run, type Run } from '../command.ts';
import {
  checksReply,
  detailQuery,
  detailReply,
  filesReply,
  listQuery,
  listReply,
  runsReply,
  toCheckState,
  toFile,
  toPullRequest,
} from './queries.ts';

const repoName = z.string().regex(/^[\w.-]+$/);
const settingsSchema = z.strictObject({
  owner: z.string().regex(/^[\w-]+$/),
  /** `id` is the name on GitHub; `name` is what the map shows. */
  repos: z.array(repoSchema.extend({ id: repoName })).min(1),
});

const longestRun = 60 * 60_000;

/** Reads GitHub through the `gh` command, using whoever is signed in there. */
export class GitHub implements CodeHostAdapter {
  readonly #owner: string;
  readonly #repos: Repo[];
  readonly #run: Run;

  constructor({ owner, repos }: z.infer<typeof settingsSchema>, runCommand: Run = run) {
    this.#owner = owner;
    this.#repos = repos;
    this.#run = runCommand;
  }

  static fromSettings(settings: unknown): GitHub {
    return new GitHub(parseSettings(settingsSchema, settings, 'Settings for GitHub'));
  }

  async listRepos(): Promise<Repo[]> {
    return this.#repos;
  }

  async listPullRequests(repo: string, limit: number): Promise<PullRequestPage> {
    const { repository } = await this.#query(listReply, listQuery, { repo, limit });
    const { nodes, pageInfo } = repository.pullRequests;
    const pullRequests = nodes.map((node) => toPullRequest(repo, node));
    return { pullRequests, truncated: pageInfo.hasNextPage };
  }

  async readPullRequest(repo: string, number: number): Promise<PullRequestDetail | null> {
    const [{ repository }, files, checks] = await Promise.all([
      this.#query(detailReply, detailQuery, { repo, number }),
      this.#get(filesReply, `${repo}/pulls/${number}/files?per_page=100`),
      this.#get(checksReply, `${repo}/commits/refs%2Fpull%2F${number}%2Fhead/check-runs`),
    ]);
    const found = repository.pullRequest;
    if (!found) return null;
    const by = (author: { login: string } | null) => author?.login ?? 'deleted account';
    const threads = found.reviewThreads.nodes.flatMap(({ path, comments }) =>
      comments.nodes.map(({ author, body }) => ({ author: by(author), body, path })),
    );
    return {
      pullRequest: toPullRequest(repo, found),
      description: found.body,
      files: files.map(toFile),
      checkRuns: checks.check_runs.map((check) => ({
        name: check.name,
        state: toCheckState(check),
      })),
      comments: [
        ...found.comments.nodes.map(({ author, body }) => ({
          author: by(author),
          body,
          path: null,
        })),
        ...threads,
      ],
    };
  }

  /**
   * GitHub doesn't record which environment a hand-started run shipped to. The latest run that was
   * under way when the live service changed is the one that changed it. Old runs can't be told by
   * their end alone, because GitHub moves it when it later deletes their logs.
   */
  async findShipped(repo: string, pipeline: string, at: string): Promise<string | null> {
    const path = `${repo}/actions/workflows/${encodeURIComponent(pipeline)}/runs?per_page=100`;
    const { workflow_runs: runs } = await this.#get(runsReply, path);
    const moment = Date.parse(at);
    const latest = runs
      .filter((item) => Date.parse(item.run_started_at) <= moment)
      .toSorted((a, b) => b.run_started_at.localeCompare(a.run_started_at))[0];
    if (!latest || moment > Date.parse(latest.updated_at)) return null;
    return moment - Date.parse(latest.run_started_at) < longestRun ? latest.head_sha : null;
  }

  async countSince(
    repo: string,
    { commit, at, folder }: { commit: string | null; at: string; folder?: string | undefined },
  ) {
    if (commit) {
      const path = `${repo}/compare/${encodeURIComponent(commit)}...HEAD?per_page=1`;
      return (await this.#get(z.object({ ahead_by: z.number() }), path)).ahead_by;
    }
    const history = z.object({
      repository: z.object({
        defaultBranchRef: z.object({
          target: z.object({ history: z.object({ totalCount: z.number() }) }),
        }),
      }),
    });
    const query = `query($owner: String!, $repo: String!, $at: GitTimestamp!, $folder: String) {
      repository(owner: $owner, name: $repo) { defaultBranchRef { target {
        ... on Commit { history(since: $at, path: $folder) { totalCount } } } } }
    }`;
    const { repository } = await this.#query(history, query, {
      repo,
      at,
      // GitHub fails on an empty folder, so leave it out.
      ...(folder ? { folder } : {}),
    });
    return repository.defaultBranchRef.target.history.totalCount;
  }

  async #get<T>(schema: z.ZodType<T>, path: string): Promise<T> {
    const args = ['api', '--method', 'GET', `repos/${this.#owner}/${path}`];
    return schema.parse(JSON.parse(await this.#run('gh', args)));
  }

  async #query<T>(schema: z.ZodType<T>, query: string, values: Record<string, string | number>) {
    const fields = Object.entries({ owner: this.#owner, ...values }).flatMap(([name, value]) => [
      typeof value === 'number' ? '-F' : '-f',
      `${name}=${value}`,
    ]);
    const reply = await this.#run('gh', ['api', 'graphql', '-f', `query=${query}`, ...fields]);
    return z.object({ data: schema }).parse(JSON.parse(reply)).data;
  }
}
