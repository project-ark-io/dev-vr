import { describe, expect, it } from 'vitest';
import {
  healthText,
  pullRequestText,
  serviceColumns,
  systemLinks,
  systemsOf,
} from '../src/client/data/systems.ts';
import type { Load } from '../src/client/data/store.ts';
import type { PullRequestsReply, ServicesReply } from '../src/model/api.ts';
import type { Service } from '../src/model/schema.ts';

const service = (id: string, group: string | null = null, health: Service['health'] = 'healthy') =>
  ({
    id,
    name: id,
    kind: 'compute',
    cloudId: 'c',
    environment: 'prod',
    group,
    health,
    updatedAt: null,
    version: null,
    parts: [],
    activity: null,
    details: [],
  }) satisfies Service;
const repo = (id: string) => ({ id, name: id });
const wire = (from: string, to: string) => ({ from, to });
const ids = (columns: Service[][]) => columns.map((column) => column.map(({ id }) => id));

describe('systems', () => {
  const workspace = {
    workspaceId: 'one',
    name: 'One',
    repos: ['shop', 'api', 'notes'].map(repo),
    systems: [
      { id: 'shop', name: 'Shop', repoIds: ['shop'], groups: ['Shop'] },
      { id: 'orders', name: 'Orders', repoIds: ['api'], groups: ['Orders'] },
    ],
  };
  const services = [service('web', 'Shop'), service('orders', 'Orders'), service('stray')];
  const connections = [wire('web', 'orders'), wire('orders', 'orders'), wire('web', 'gone')];
  const load: Load<ServicesReply> = {
    status: 'ready',
    value: { workspaceId: 'one', services, connections, unreachable: [] },
  };

  it('gathers what no system claims, so nothing disappears', () => {
    const systems = systemsOf(workspace, load);
    expect(systems.map(({ name }) => name)).toEqual(['Shop', 'Orders', 'Everything else']);
    expect(systems[2]).toMatchObject({ repos: [repo('notes')], services: [service('stray')] });
  });

  it('shows one system when none are set up', () => {
    const systems = systemsOf({ ...workspace, systems: [] }, { status: 'loading' });
    expect(systems).toMatchObject([{ name: 'Everything', repos: workspace.repos }]);
  });

  it('links systems whose services are connected', () => {
    expect(systemLinks(systemsOf(workspace, load), connections)).toEqual([wire('shop', 'orders')]);
  });
});

describe('service columns', () => {
  it('puts callers left of everything they call', () => {
    const services = ['db', 'api', 'web'].map((id) => service(id));
    const connections = [wire('web', 'api'), wire('api', 'db'), wire('web', 'db')];
    expect(ids(serviceColumns(services, connections, 4))).toEqual([['web'], ['api'], ['db']]);
  });

  it('places every service once, even in a loop or a long list', () => {
    const loop = ['a', 'b', 'c'].map((id) => service(id));
    const around = [wire('a', 'b'), wire('b', 'c'), wire('c', 'a'), wire('a', 'a')];
    expect(ids(serviceColumns(loop, around, 4))).toEqual([['a'], ['b'], ['c']]);
    const many = Array.from({ length: 9 }, (_, index) => service(String(index)));
    expect(serviceColumns(many, [], 4).map((column) => column.length)).toEqual([4, 4, 1]);
  });
});

describe('summaries', () => {
  it('says the worst health first', () => {
    const services = [service('a'), service('b', null, 'degraded'), service('c', null, 'down')];
    expect(healthText(services)).toBe('1 of 3 down');
    expect(healthText(services.slice(0, 2))).toBe('1 of 2 degraded');
    expect(healthText(services.slice(0, 1))).toBe('1 healthy');
    expect(healthText([])).toBe('No services');
  });

  it('never counts a repo that failed as having no pull requests', () => {
    const empty = { workspaceId: 'one', pullRequests: [], truncated: false };
    const loads = new Map<string, Load<PullRequestsReply>>([
      ['a', { status: 'ready', value: empty }],
      ['b', { status: 'failed' }],
    ]);
    expect(pullRequestText([repo('a'), repo('b')], loads)).toBe('0 open · 0 ready · 1 not loaded');
    expect(pullRequestText([repo('b')], loads)).toBe("Couldn't load pull requests");
    expect(pullRequestText([repo('a'), repo('new')], loads)).toBe('Loading pull requests…');
  });
});
