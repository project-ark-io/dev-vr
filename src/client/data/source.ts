import type { z } from 'zod';
import {
  deploysReply,
  pullRequestReply,
  pullRequestsReply,
  servicesReply,
  workspaceReply,
} from '../../model/api.ts';
import type {
  DeploysReply,
  PullRequestReply,
  PullRequestsReply,
  ServicesReply,
  WorkspaceReply,
} from '../../model/api.ts';

export interface Source {
  workspace(signal: AbortSignal): Promise<WorkspaceReply>;
  services(signal: AbortSignal): Promise<ServicesReply>;
  deploys(signal: AbortSignal): Promise<DeploysReply>;
  pullRequests(repoId: string, signal: AbortSignal): Promise<PullRequestsReply>;
  pullRequest(repoId: string, number: number, signal: AbortSignal): Promise<PullRequestReply>;
}

async function read<T>(schema: z.ZodType<T>, path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return schema.parse(await response.json());
}

const repoPath = (repoId: string) => `/api/repos/${encodeURIComponent(repoId)}/pull-requests`;

export const serverSource: Source = {
  workspace: (signal) => read(workspaceReply, '/api/workspace', signal),
  services: (signal) => read(servicesReply, '/api/services', signal),
  deploys: (signal) => read(deploysReply, '/api/deploys', signal),
  pullRequests: (repoId, signal) => read(pullRequestsReply, repoPath(repoId), signal),
  pullRequest: (repoId, number, signal) =>
    read(pullRequestReply, `${repoPath(repoId)}/${number}`, signal),
};
