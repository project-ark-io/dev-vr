import { z } from 'zod';
import { pullRequestDetailSchema, pullRequestSchema, repoSchema } from './schema.ts';

/** What the local server sends the headset. Every reply names its workspace, so late ones can be dropped. */
export const workspaceReply = z.strictObject({
  workspaceId: z.string(),
  name: z.string(),
  repos: z.array(repoSchema),
});

export const pullRequestsReply = z.strictObject({
  workspaceId: z.string(),
  pullRequests: z.array(pullRequestSchema),
  /** True when the source had more than the limit. */
  truncated: z.boolean(),
});

export const pullRequestReply = z.strictObject({
  workspaceId: z.string(),
  detail: pullRequestDetailSchema,
});

export type WorkspaceReply = z.infer<typeof workspaceReply>;
export type PullRequestsReply = z.infer<typeof pullRequestsReply>;
export type PullRequestReply = z.infer<typeof pullRequestReply>;
