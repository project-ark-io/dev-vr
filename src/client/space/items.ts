import type { Repo, Service } from '../../model/schema.ts';
import { activityText, sparksFor } from '../data/activity.ts';
import type { WorkspaceStore } from '../data/store.ts';
import {
  isNeglected,
  repoCare,
  repoNeeds,
  serviceCare,
  serviceNeeds,
  type Need,
} from '../data/care.ts';
import { tendList } from '../data/tend.ts';
import { deploysOf, shippingText, worstShipping } from '../data/shipping.ts';
import { healthLabels, healthText, pullRequestText, worstHealth } from '../data/systems.ts';
import type { SystemParts } from '../data/systems.ts';
import { colors, healthColors, shippingColors } from '../panels/theme.ts';
import { safeLine } from '../text/safe.ts';
import type { TerminalStore } from '../terminals/store.ts';
import type { GraphItem } from './graph.ts';
import type { Place } from './layout.ts';

export const kindLabels: Record<Service['kind'], string> = {
  compute: 'Server',
  function: 'Function',
  database: 'Database',
  queue: 'Queue',
  storage: 'File storage',
  website: 'Website',
  other: 'Other service',
};

const reason = (needs: Need[]) => {
  const [worst] = needs;
  return worst ? safeLine(worst.text) : null;
};
const spoken = (needs: Need[]) => {
  const texts = needs.filter(isNeglected).map(({ text }) => text);
  return texts.length ? `. Needs tending: ${texts.join('. ')}` : '';
};

export const repoItemId = (repoId: string) => `repo ${repoId}`;
export const serviceItemId = (serviceId: string) => `service ${serviceId}`;

export function repoItem(
  repo: Repo,
  store: WorkspaceStore,
  { place, small, press }: { place: Place; small: boolean; press: () => void },
): GraphItem {
  const pulls = () => pullRequestText([repo], store.pullRequests);
  const shipped = () => shippingText(store.deploys, repo.id);
  return {
    id: repoItemId(repo.id),
    kind: 'repo',
    condition: () => ({ above: [repoCare(repo, store)], below: [] }),
    small,
    place,
    press,
    label: () => ({
      name: safeLine(repo.name),
      lines: [shipped(), pulls()],
      color: shippingColors[worstShipping(deploysOf(store.deploys, repo.id))],
      health: null,
    }),
    why: () => reason(repoNeeds(repo, store)),
    describe: () => `${repo.name}. Repo. ${shipped()}. ${pulls()}${spoken(repoNeeds(repo, store))}`,
  };
}

export function serviceItem(
  service: Service,
  { place, small, press }: { place: Place; small: boolean; press: () => void },
): GraphItem {
  const { id, name, kind, health, parts, activity } = service;
  const what = parts.length ? `${kindLabels[kind]} ×${parts.length}` : kindLabels[kind];
  const lines = [healthLabels[health], activity ? activityText(activity) : what];
  const busy = activity ? `. ${activityText(activity)} in the last day` : '';
  return {
    id: serviceItemId(id),
    kind,
    small,
    place,
    press,
    sparks: sparksFor(service),
    condition: () => ({ above: [serviceCare(service)], below: [] }),
    label: () => ({ name: safeLine(name), lines, color: healthColors[health], health }),
    why: () => reason(serviceNeeds(service)),
    describe: () => `${name}. ${kindLabels[kind]}. ${healthLabels[health]}${busy}`,
  };
}

export function terminalsItem(
  store: TerminalStore,
  { place, press }: { place: Place; press: () => void },
): GraphItem {
  const facts = () => {
    if (!store.lock.open) return store.lock.ready ? 'Locked' : 'Needs a passkey';
    return store.list.status === 'ready' ? `${store.list.value.length} open` : 'Loading…';
  };
  return {
    id: 'terminals',
    kind: 'terminal',
    condition: () => ({ above: ['thriving'], below: [] }),
    small: false,
    place,
    press,
    label: () => ({ name: 'Terminals', lines: [facts()], color: colors.quiet, health: null }),
    describe: () => `Terminals. ${facts()}`,
  };
}

export function systemItem(
  system: SystemParts,
  store: WorkspaceStore,
  { place, press }: { place: Place; press: () => void },
): GraphItem {
  const health = worstHealth(system.services);
  const facts = () => {
    const { status } = store.services;
    const loading = status === 'loading' ? 'Loading services…' : "Couldn't load services";
    return [
      status === 'ready' ? healthText(system.services) : loading,
      pullRequestText(system.repos, store.pullRequests),
    ];
  };
  return {
    id: `system ${system.id}`,
    kind: 'system',
    small: false,
    place,
    press,
    /** As busy as its busiest service, since different units can't be added up. */
    sparks: Math.max(0, ...system.services.map(sparksFor)),
    condition: () => ({
      above: system.services.map(serviceCare),
      below: system.repos.map((repo) => repoCare(repo, store)),
    }),
    label: () => ({
      name: safeLine(system.name),
      lines: facts(),
      color: healthColors[health ?? 'unknown'],
      health,
    }),
    why: () => {
      const [worst] = tendList([system], store).tasks;
      return worst ? safeLine(`${worst.name}: ${worst.text}`) : null;
    },
    describe: () => `${system.name}. System. ${facts().join('. ')}`,
  };
}
