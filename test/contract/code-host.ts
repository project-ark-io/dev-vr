import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { CodeHostAdapter } from '../../src/model/adapters.ts';
import { pullRequestDetailSchema, pullRequestSchema, repoSchema } from '../../src/model/schema.ts';

/** Every code host adapter must pass these. `repoId` needs at least two pull requests. */
export function codeHostContract(name: string, open: () => CodeHostAdapter, repoId: string): void {
  describe(`${name} code host`, () => {
    it('lists repos in the general format, with unique IDs', async () => {
      const repos = z.array(repoSchema).parse(await open().listRepos());
      expect(new Set(repos.map((repo) => repo.id)).size).toBe(repos.length);
      expect(repos.map((repo) => repo.id)).toContain(repoId);
    });

    it('respects the limit and says when it left some out', async () => {
      const page = await open().listPullRequests(repoId, 1);
      expect(z.array(pullRequestSchema).parse(page.pullRequests)).toHaveLength(1);
      expect(page.truncated).toBe(true);
    });

    it('reads the same pull request that it lists', async () => {
      const adapter = open();
      const [first] = (await adapter.listPullRequests(repoId, 1)).pullRequests;
      const detail = await adapter.readPullRequest(repoId, first?.number ?? 0);
      expect(pullRequestDetailSchema.parse(detail).pullRequest).toEqual(first);
    });

    it('returns null for a pull request that does not exist', async () => {
      expect(await open().readPullRequest(repoId, 999_999_999)).toBeNull();
    });

    it('rejects an unknown repo instead of returning an empty list', async () => {
      await expect(open().listPullRequests('no-such-repo', 1)).rejects.toThrow();
    });

    it('counts waiting commits, and never invents a shipped version', async () => {
      const at = '2026-01-05T12:00:00Z';
      expect(await open().countSince(repoId, { commit: null, at })).toBeGreaterThanOrEqual(0);
      expect(await open().findShipped(repoId, 'no-such-pipeline', at)).toBeNull();
    });
  });
}
