import { describe, expect, it } from 'vitest';
import { samplePullRequest } from '../src/adapters/sample/content.ts';
import { readAddress, writeAddress } from '../src/client/address.ts';
import { byReadiness, readiness } from '../src/client/data/readiness.ts';
import type { Source } from '../src/client/data/source.ts';
import { every, Refresher } from '../src/client/data/refresh.ts';
import { home, WorkspaceStore, type Change } from '../src/client/data/store.ts';
import type { PullRequest } from '../src/model/schema.ts';

const ready: PullRequest = {
  ...samplePullRequest('shop', 0, 1),
  draft: false,
  checks: 'passing',
  review: 'approved',
  merge: 'clean',
};

describe('readiness', () => {
  it('is ready only when every condition is met', () => {
    expect(readiness(ready)).toBe('ready');
    expect(readiness({ ...ready, checks: 'none' })).toBe('ready');
    expect(readiness({ ...ready, draft: true })).toBe('waiting');
    expect(readiness({ ...ready, checks: 'running' })).toBe('waiting');
    expect(readiness({ ...ready, review: 'waiting' })).toBe('waiting');
    expect(readiness({ ...ready, merge: 'unknown' })).toBe('waiting');
    expect(readiness({ ...ready, merge: 'conflicts' })).toBe('needs-work');
    expect(readiness({ ...ready, checks: 'failing' })).toBe('needs-work');
    expect(readiness({ ...ready, review: 'changes-requested' })).toBe('needs-work');
  });

  it('puts ready ones first', () => {
    const blocked = { ...ready, merge: 'conflicts' as const, updatedAt: '2026-02-01T00:00:00Z' };
    expect(byReadiness([blocked, ready])).toEqual([ready, blocked]);
  });
});

it('reads back the address it writes, and ignores a malformed one', () => {
  const pullRequest = { repoId: 'team/shop app', number: 12 };
  const spots = [
    home,
    { ...home, pullRequest },
    { ...home, systemId: 'orders' },
    { ...home, tending: true },
    { ...home, systemId: 'orders', serviceId: 'arn:aws:x/orders db' },
    { ...home, systemId: 'orders', repoId: 'orders-api' },
  ];
  for (const spot of spots) expect(readAddress(writeAddress(spot))).toEqual(spot);
  const broken = ['', '#/', '#/pr/shop/0', '#/pr/shop/x', '#/pr/shop', '#/pr/%E0%A4%A/1'];
  for (const hash of [
    ...broken,
    '#/system/',
    '#/system/a/b/c',
    '#/system/a/%E0%A4%A',
    'x/pr/a/1',
  ]) {
    expect(readAddress(hash)).toEqual(home);
  }
});

function fakeSource(overrides: Partial<Source> = {}): Source {
  const workspaceId = 'one';
  return {
    workspace: async () => ({
      workspaceId,
      name: 'One',
      repos: ['shop', 'broken'].map((id) => ({ id, name: id })),
      systems: [],
    }),
    services: async () => ({ workspaceId, services: [], connections: [], unreachable: [] }),
    deploys: async () => ({ workspaceId, deploys: [] }),
    pullRequests: async (repoId) => {
      if (repoId === 'broken') throw new Error('offline');
      return { workspaceId, pullRequests: [ready], truncated: false };
    },
    pullRequest: async (repoId, number) => ({
      workspaceId,
      detail: {
        pullRequest: { ...ready, repoId, number },
        description: '',
        files: [],
        checkRuns: [],
        comments: [],
      },
    }),
    ...overrides,
  };
}

describe('workspace store', () => {
  it('keeps other repos when one fails, and recovers on retry', async () => {
    let online = false;
    const base = fakeSource();
    const source = fakeSource({
      pullRequests: (repoId, signal) => base.pullRequests(online ? 'shop' : repoId, signal),
    });
    const store = new WorkspaceStore(source);
    await store.load();
    expect(store.pullRequests.get('shop')?.status).toBe('ready');
    expect(store.pullRequests.get('broken')?.status).toBe('failed');
    online = true;
    await store.loadRepo('broken');
    expect(store.pullRequests.get('broken')?.status).toBe('ready');
  });

  it('ignores a pull request that arrives after another was opened', async () => {
    const waiting: (() => void)[] = [];
    const base = fakeSource();
    const store = new WorkspaceStore(
      fakeSource({
        pullRequest: async (repoId, number, signal) => {
          await new Promise<void>((resolve) => waiting.push(resolve));
          return base.pullRequest(repoId, number, signal);
        },
      }),
    );
    await store.load();
    const first = store.show({ repoId: 'shop', number: 1 });
    const second = store.show({ repoId: 'shop', number: 2 });
    waiting[1]?.();
    waiting[0]?.();
    await Promise.all([first, second]);
    expect(store.detail).toMatchObject({ value: { pullRequest: { number: 2 } } });
  });

  it('returns to the same system when a pull request closes', async () => {
    const store = new WorkspaceStore(fakeSource());
    await store.load();
    await store.go({ ...home, systemId: 'orders' });
    await store.show({ repoId: 'shop', number: 1 });
    await store.show(null);
    expect(store.spot).toEqual({ ...home, systemId: 'orders' });
  });

  it('drops everything when the server switches to another workspace', async () => {
    const base = fakeSource();
    let workspaceId = 'one';
    const store = new WorkspaceStore(
      fakeSource({
        workspace: async (signal) => ({
          ...(await base.workspace(signal)),
          workspaceId,
          repos: workspaceId === 'one' ? [{ id: 'shop', name: 'shop' }] : [],
        }),
        services: async () => ({ workspaceId, services: [], connections: [], unreachable: [] }),
        deploys: async () => ({ workspaceId, deploys: [] }),
        pullRequests: async () => ({ workspaceId, pullRequests: [ready], truncated: false }),
      }),
    );
    await store.load();
    await store.go({ ...home, systemId: 'shop', pullRequest: { repoId: 'shop', number: 1 } });
    workspaceId = 'two';
    await store.loadRepo('shop');
    await new Promise((resolve) => setImmediate(resolve));
    expect(store.pullRequests.size).toBe(0);
    expect(store.spot).toEqual(home);
    expect(store.detail.status).toBe('loading');
  });
});

describe('refreshing', () => {
  const cloud = (unreachable: string[] = []) => ({
    workspaceId: 'one',
    services: [],
    connections: [],
    unreachable,
  });

  it('keeps what it had and says how old it is, then recovers', async () => {
    let reply = async () => cloud();
    const store = new WorkspaceStore(fakeSource({ services: () => reply() }));
    await store.load();
    const changes: Change[] = [];
    store.subscribe((change) => changes.push(change));
    await store.refreshServices();
    expect(changes).toEqual([]);
    for (const problem of [() => Promise.reject(new Error('offline')), async () => cloud(['a'])]) {
      reply = problem;
      await store.refreshServices();
      expect(store.services).toEqual({ status: 'ready', value: cloud() });
      expect(store.staleSince).toBeGreaterThan(0);
    }
    expect(changes).toEqual([{ kind: 'services' }]);
    reply = async () => cloud();
    await store.refreshServices();
    expect(store.staleSince).toBeNull();
    expect(changes).toHaveLength(2);
  });

  it('brings back a repo that failed, without clearing the others', async () => {
    let online = false;
    const base = fakeSource();
    const store = new WorkspaceStore(
      fakeSource({
        pullRequests: (repoId, signal) => base.pullRequests(online ? 'shop' : repoId, signal),
      }),
    );
    await store.load();
    online = true;
    const changes: Change[] = [];
    store.subscribe((change) => changes.push(change));
    await store.refreshCode();
    expect(changes).toEqual([{ kind: 'repo', repoId: 'broken' }]);
    expect(store.staleSince).toBeNull();
  });

  it('runs on time, but never while a pull request is open', async () => {
    let reads = 0;
    const store = new WorkspaceStore(
      fakeSource({
        services: async () => {
          reads++;
          return cloud();
        },
      }),
    );
    await store.load();
    const refresher = new Refresher(store, 0);
    await refresher.tick(every.services - 1);
    expect(reads).toBe(1);
    await store.show({ repoId: 'shop', number: 1 });
    await refresher.tick(every.services);
    expect(reads).toBe(1);
    await store.show(null);
    await refresher.tick(every.services);
    await refresher.tick(every.services + 1);
    expect(reads).toBe(2);
  });
});
