import { z } from 'zod';
import {
  connectionSchema,
  deploySchema,
  pullRequestDetailSchema,
  pullRequestSchema,
  repoSchema,
  screenSchema,
  serviceSchema,
  systemSchema,
  terminalSchema,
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

/** Whether this person can use terminals right now. */
export const lockReply = z.strictObject({
  /** The workspace has terminals. */
  offered: z.boolean(),
  /** This person has a passkey for this address. */
  ready: z.boolean(),
  open: z.boolean(),
});

/** A device waiting to be unlocked by another. It shows the number and keeps the secret. */
export const askReply = z.strictObject({
  number: z.string().regex(/^\d{4}$/),
  secret: z.string().min(1),
});

/** Whether the waiting device is unlocked yet. */
export const collectReply = z.strictObject({ open: z.boolean() });

export const terminalsReply = z.strictObject({ terminals: z.array(terminalSchema) });

/** `stamp` names this exact screen. Send it back to wait for the next change. */
export const screenReply = z.strictObject({ stamp: z.string(), screen: screenSchema });

export type AskReply = z.infer<typeof askReply>;
export type CollectReply = z.infer<typeof collectReply>;
export type LockReply = z.infer<typeof lockReply>;
export type TerminalsReply = z.infer<typeof terminalsReply>;
export type ScreenReply = z.infer<typeof screenReply>;
export type DeploysReply = z.infer<typeof deploysReply>;
export type WorkspaceReply = z.infer<typeof workspaceReply>;
export type ServicesReply = z.infer<typeof servicesReply>;
export type PullRequestsReply = z.infer<typeof pullRequestsReply>;
export type PullRequestReply = z.infer<typeof pullRequestReply>;
