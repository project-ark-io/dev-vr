import { describe, expect, it } from 'vitest';
import { samplePullRequest } from '../src/adapters/sample/content.ts';
import { tendList, tendText } from '../src/client/data/tend.ts';
import type { Load } from '../src/client/data/store.ts';
import type { SystemParts } from '../src/client/data/systems.ts';
import type { DeploysReply, PullRequestsReply } from '../src/model/api.ts';
import type { Service } from '../src/model/schema.ts';

const now = Date.UTC(2026, 5, 30);
const service = (id: string, health: Service['health'], cloudId: string): Service => ({
  id,
  name: id,
  kind: 'compute',
  cloudId,
  environment: 'prod',
  group: null,
  health,
  updatedAt: null,
  version: null,
  parts: [],
  activity: {
    unit: 'requests',
    hours: Array<number>(24).fill(1),
    errors: health === 'down' ? 9 : 0,
  },
  details: [],
});
const pulls = (repoId: string, days: number[]): Load<PullRequestsReply> => ({
  status: 'ready',
  value: {
    workspaceId: 'one',
    truncated: false,
    pullRequests: days.map((day, index) => ({
      ...samplePullRequest(repoId, 0, index),
      title: `Change ${index}`,
      updatedAt: new Date(now - day * 86_400_000).toISOString(),
    })),
  },
});
const deploys = (waiting: Record<string, number | null>): Load<DeploysReply> => ({
  status: 'ready',
  value: {
    workspaceId: 'one',
    deploys: Object.entries(waiting).map(([repoId, count]) => ({
      repoId,
      serviceId: 'web',
      commit: null,
      finishedAt: null,
      waiting: count,
    })),
  },
});
const repo = (id: string) => ({ id, name: id });

describe('tend list', () => {
  const systems: SystemParts[] = [
    {
      id: 'shop',
      name: 'Shop',
      repos: [repo('site'), repo('shared')],
      services: [
        service('web', 'degraded', 'first-cloud'),
        service('db', 'healthy', 'first-cloud'),
      ],
    },
    {
      id: 'stock',
      name: 'Stock',
      repos: [repo('shared'), repo('quiet')],
      services: [
        service('jobs', 'down', 'second-cloud'),
        service('files', 'unknown', 'second-cloud'),
      ],
    },
  ];
  const known = {
    deploys: deploys({ site: 7, shared: 1, quiet: null }),
    pullRequests: new Map([
      ['site', pulls('site', [2])],
      ['shared', pulls('shared', [1, 20, 50])],
      ['quiet', pulls('quiet', [])],
    ]),
  };

  it('puts the worst first, whichever cloud it is on, with where to go', () => {
    const list = tendList(systems, known, now);
    expect(list.tasks.map(({ name, text, spot }) => [name, text, spot])).toEqual([
      ['jobs', 'Down · 9 failed in the last day', { systemId: 'stock', serviceId: 'jobs' }],
      [
        'shared',
        'Untouched for 50 days: Change 2',
        { pullRequest: { repoId: 'shared', number: 102 } },
      ],
      ['web', 'Degraded', { systemId: 'shop', serviceId: 'web' }],
      ['site', '7 commits waiting to ship', { systemId: 'shop', repoId: 'site' }],
      [
        'shared',
        'Untouched for 20 days: Change 1',
        { pullRequest: { repoId: 'shared', number: 101 } },
      ],
    ]);
    expect(tendText(list)).toBe("2 rotting · 3 wilting · 2 couldn't be fully checked");
  });

  it('never claims all is well while something is unknown', () => {
    const [, second] = systems;
    if (!second) throw new Error('No system');
    const loading = { deploys: { status: 'loading' }, pullRequests: new Map() } as const;
    const quiet = { ...second, services: [] };
    expect(tendText(tendList([quiet], loading, now))).toBe(
      "Nothing needs tending · 2 couldn't be fully checked",
    );
    expect(tendText({ tasks: [], unknown: 0 })).toBe('Nothing needs tending');
  });
});
