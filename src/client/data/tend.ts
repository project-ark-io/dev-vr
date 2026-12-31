import { isNeglected, repoNeeds, serviceNeeds, worstNeedFirst, type Need } from './care.ts';
import type { Spot, WorkspaceStore } from './store.ts';
import type { SystemParts } from './systems.ts';

/** Something to look after, and where to go to do it. */
export interface Task extends Need {
  name: string;
  spot: Partial<Spot>;
}

export interface TendList {
  /** Worst first. */
  tasks: Task[];
  /** Repos and services with something that couldn't be checked, so silence isn't taken for health. */
  unknown: number;
}

type Known = Pick<WorkspaceStore, 'deploys' | 'pullRequests'>;

/** Everything in these systems that isn't thriving. A repo two systems share is listed once. */
export function tendList(systems: SystemParts[], known: Known, now = Date.now()): TendList {
  const all: Task[][] = [];
  const services = systems.flatMap(({ id: systemId, services }) =>
    services.map((service) => ({ systemId, service })),
  );
  for (const { systemId, service } of services) {
    const spot = { systemId, serviceId: service.id };
    all.push(serviceNeeds(service).map((need) => ({ ...need, name: service.name, spot })));
  }
  const seen = new Set<string>();
  for (const { id: systemId, repos } of systems) {
    for (const { id: repoId, name } of repos) {
      if (seen.has(repoId)) continue;
      seen.add(repoId);
      const spotFor = ({ pullRequest: number }: Need): Partial<Spot> =>
        number === undefined ? { systemId, repoId } : { pullRequest: { repoId, number } };
      const needs = repoNeeds({ id: repoId }, known, now);
      all.push(needs.map((need) => ({ ...need, name, spot: spotFor(need) })));
    }
  }
  return {
    tasks: worstNeedFirst(all.flat().filter(isNeglected)),
    unknown: all.filter((needs) => needs.some((need) => !isNeglected(need))).length,
  };
}

export function tendText({ tasks, unknown }: TendList): string {
  const rotting = tasks.filter(({ care }) => care === 'rotting').length;
  const parts = [
    rotting ? `${rotting} rotting` : '',
    tasks.length > rotting ? `${tasks.length - rotting} wilting` : '',
    unknown ? `${unknown} couldn't be fully checked` : '',
  ].filter(Boolean);
  if (tasks.length > 0) return parts.join(' · ');
  return ['Nothing needs tending', ...parts].join(' · ');
}
