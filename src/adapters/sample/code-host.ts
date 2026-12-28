import { z } from 'zod';
import type { CodeHostAdapter, PullRequestPage } from '../../model/adapters.ts';
import type { PullRequest, PullRequestDetail, Repo } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';
import { sampleDescription, sampleFiles, samplePullRequest } from './content.ts';

const settingsSchema = z.strictObject({
  repos: z.array(
    z.strictObject({
      id: z.string().min(1),
      name: z.string().min(1),
      pullRequests: z.number().int().min(0).max(200),
      /** Makes every read fail, to show what an unreachable repo looks like. */
      unreachable: z.boolean().default(false),
    }),
  ),
});

type Settings = z.infer<typeof settingsSchema>;

export class SampleCodeHost implements CodeHostAdapter {
  readonly #settings: Settings;

  constructor(settings: Settings) {
    this.#settings = settings;
  }

  static fromSettings(settings: unknown): SampleCodeHost {
    return new SampleCodeHost(parseSettings(settingsSchema, settings, 'Sample code host settings'));
  }

  async listRepos(): Promise<Repo[]> {
    return this.#settings.repos.map(({ id, name }) => ({ id, name }));
  }

  async listPullRequests(repoId: string, limit: number): Promise<PullRequestPage> {
    const all = this.#pullRequests(repoId);
    return { pullRequests: all.slice(0, limit), truncated: all.length > limit };
  }

  async readPullRequest(repoId: string, number: number): Promise<PullRequestDetail | null> {
    const pullRequest = this.#pullRequests(repoId).find((item) => item.number === number);
    if (!pullRequest) return null;
    return {
      pullRequest,
      description: sampleDescription,
      files: sampleFiles(pullRequest),
      checkRuns: [
        { name: 'lint', state: 'passing' },
        { name: 'test', state: pullRequest.checks },
      ],
      comments: [
        { author: 'sam', body: 'Could this round half up?', path: 'src/orders/total.ts' },
        { author: 'robin', body: 'Tested with the January orders.', path: null },
      ],
    };
  }

  async findShipped(repoId: string, pipeline: string, at: string): Promise<string | null> {
    if (pipeline !== 'release') return null;
    return `${this.#indexOf(repoId)}`.padStart(2, '0') + at.replace(/\D/g, '').slice(2, 12);
  }

  async countSince(repoId: string): Promise<number> {
    return [3, 0, 1, 12, 0][this.#indexOf(repoId)] ?? 0;
  }

  #indexOf(repoId: string): number {
    const index = this.#settings.repos.findIndex((repo) => repo.id === repoId);
    if (index < 0) throw new Error('Unknown repo');
    return index;
  }

  #pullRequests(repoId: string): PullRequest[] {
    const index = this.#indexOf(repoId);
    const repo = this.#settings.repos[index];
    if (!repo) throw new Error('Unknown repo');
    if (repo.unreachable) throw new Error('Sample repo is set to be unreachable');
    return Array.from({ length: repo.pullRequests }, (_, item) =>
      samplePullRequest(repo.id, index, item),
    );
  }
}
