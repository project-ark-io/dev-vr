import { z } from 'zod';
import {
  connectionSchema,
  deploySchema,
  pullRequestDetailSchema,
  pullRequestSchema,
  repoSchema,
  serviceSchema,
  systemSchema,
} from './schema.ts';

/** What the local server sends the headset. Every reply names its workspace, so late ones can be dropped. */
export const workspaceReply = z.strictObject({
  workspaceId: z.string(),
  name: z.string(),
  repos: z.array(repoSchema),
  systems: z.array(systemSchema),
});

export const servicesReply = z.strictObject({
  workspaceId: z.string(),
  services: z.array(serviceSchema),
  connections: z.array(connectionSchema),
  /** Clouds that could not be read, so missing services are never mistaken for none. */
  unreachable: z.array(z.string()),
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

export const deploysReply = z.strictObject({
  workspaceId: z.string(),
  deploys: z.array(deploySchema),
});

export type DeploysReply = z.infer<typeof deploysReply>;
export type WorkspaceReply = z.infer<typeof workspaceReply>;
export type ServicesReply = z.infer<typeof servicesReply>;
export type PullRequestsReply = z.infer<typeof pullRequestsReply>;
export type PullRequestReply = z.infer<typeof pullRequestReply>;
