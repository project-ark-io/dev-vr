import type { PullRequestsReply, ServicesReply, WorkspaceReply } from '../../model/api.ts';
import type { Connection, Repo, Service } from '../../model/schema.ts';
import { daysUntouched, neglect } from './care.ts';
import { readiness } from './readiness.ts';
import type { Load } from './store.ts';

/** A system with its repos and services looked up. */
export interface SystemParts {
  id: string;
  name: string;
  repos: Repo[];
  services: Service[];
}

/** Holds what no system claims, so nothing is ever left off the map. Real ids can't contain "_". */
const leftoverId = '_other';

export function systemsOf(
  { repos, systems }: WorkspaceReply,
  services: Load<ServicesReply>,
): SystemParts[] {
  const all = services.status === 'ready' ? services.value.services : [];
  const parts = systems.map(({ id, name, repoIds, groups }) => ({
    id,
    name,
    repos: repos.filter((repo) => repoIds.includes(repo.id)),
    services: all.filter(({ group }) => group !== null && groups.includes(group)),
  }));
  const claimed = new Set(parts.flatMap((part) => [...part.repos, ...part.services]));
  const leftover = {
    id: leftoverId,
    name: systems.length ? 'Everything else' : 'Everything',
    repos: repos.filter((repo) => !claimed.has(repo)),
    services: all.filter((service) => !claimed.has(service)),
  };
  return leftover.repos.length || leftover.services.length ? [...parts, leftover] : parts;
}

/** One link for each pair of systems whose services are connected. */
export function systemLinks(systems: SystemParts[], connections: Connection[]): Connection[] {
  const owner = new Map(systems.flatMap(({ id, services }) => services.map((s) => [s.id, id])));
  const links = new Map<string, Connection>();
  for (const connection of connections) {
    const from = owner.get(connection.from);
    const to = owner.get(connection.to);
    if (from && to && from !== to) links.set(`${from} ${to}`, { from, to });
  }
  return [...links.values()];
}

/** Puts callers left of what they call. A loop is broken at its first service. */
export function serviceColumns(
  services: Service[],
  connections: Connection[],
  rows: number,
): Service[][] {
  const columns: Service[][] = [];
  let left = services;
  while (left.length > 0) {
    const ids = new Set(left.map((service) => service.id));
    const called = new Set(
      connections.filter(({ from, to }) => from !== to && ids.has(from)).map(({ to }) => to),
    );
    const free = left.filter((service) => !called.has(service.id));
    const next = free.length ? free : left.slice(0, 1);
    for (let start = 0; start < next.length; start += rows) {
      columns.push(next.slice(start, start + rows));
    }
    left = left.filter((service) => !next.includes(service));
  }
  return columns;
}

export type Health = Service['health'];
const worstFirst: Health[] = ['down', 'degraded', 'unknown', 'healthy'];
export const healthLabels: Record<Health, string> = {
  healthy: 'Healthy',
  degraded: 'Degraded',
  down: 'Down',
  unknown: 'Health unknown',
};

/** Null when there are no services to judge by. */
export function worstHealth(services: Service[]): Health | null {
  return worstFirst.find((health) => services.some((item) => item.health === health)) ?? null;
}

export function healthText(services: Service[]): string {
  const health = worstHealth(services);
  if (!health) return 'No services';
  if (health === 'healthy') return `${services.length} healthy`;
  const count = services.filter((service) => service.health === health).length;
  return `${count} of ${services.length} ${health === 'unknown' ? 'unknown' : health}`;
}

export function pullRequestText(
  repos: Repo[],
  loads: ReadonlyMap<string, Load<PullRequestsReply>>,
): string {
  if (repos.length === 0) return 'No repos';
  const all = repos.map((repo) => loads.get(repo.id)?.status ?? 'loading');
  const lists = repos.flatMap((repo) => {
    const load = loads.get(repo.id);
    return load?.status === 'ready' ? [load.value] : [];
  });
  const open = lists.flatMap((list) => list.pullRequests);
  const ready = open.filter((item) => readiness(item) === 'ready').length;
  const untouched = open.filter(
    (item) => daysUntouched(item.updatedAt, Date.now()) >= neglect.days.wilting,
  ).length;
  const stale = untouched ? ` · ${untouched} stale` : '';
  const more = lists.some((list) => list.truncated) ? '+' : '';
  const failed = all.filter((status) => status === 'failed').length;
  if (failed === repos.length) return "Couldn't load pull requests";
  if (all.includes('loading')) return 'Loading pull requests…';
  const missing = failed ? ` · ${failed} not loaded` : '';
  return `${open.length}${more} open · ${ready} ready${stale}${missing}`;
}
