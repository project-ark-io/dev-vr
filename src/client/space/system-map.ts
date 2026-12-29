import { Group } from 'three';
import { deploysOf, shippersFirst, worstShipping } from '../data/shipping.ts';
import type { Spot, WorkspaceStore } from '../data/store.ts';
import { systemLinks, type SystemParts } from '../data/systems.ts';
import type { Panel } from '../panels/panel.ts';
import { shippingColors } from '../panels/theme.ts';
import { createTitle } from '../panels/toolbar.ts';
import { safeLine } from '../text/safe.ts';
import type { TerminalStore } from '../terminals/store.ts';
import { Graph, type GraphWire } from './graph.ts';
import { repoItem, repoItemId, systemItem, terminalsItem } from './items.ts';
import { around, mapLayout, terminalsPlace, type Place } from './layout.ts';
import type { View } from './view.ts';

type Go = (spot: Partial<Spot>) => void;

/** The first screen: every system, with the repos that ship to it hanging underneath. */
export class SystemMap implements View {
  readonly group = new Group();
  readonly #store: WorkspaceStore;
  readonly #terminals: TerminalStore;
  readonly #go: Go;
  readonly #graph: Graph;
  readonly #title: Panel;

  constructor(
    { store, terminals }: { store: WorkspaceStore; terminals: TerminalStore },
    textScale: () => number,
    go: Go,
  ) {
    this.#store = store;
    this.#terminals = terminals;
    this.#go = go;
    this.#graph = new Graph(textScale);
    this.#title = createTitle(() => this.#heading());
    this.#title.moveTo(around(0, 0.49, 1.9));
    this.group.add(this.#graph.group, this.#title.mesh);
  }

  rebuild(systems: SystemParts[]): void {
    const store = this.#store;
    const layout = mapLayout(systems.map(({ repos }) => repos.length));
    const items = systems.flatMap((system, at) => {
      const { id: systemId } = system;
      const spot = layout[at];
      if (!spot) return [];
      return [
        systemItem(system, store, { place: spot.system, press: () => this.#go({ systemId }) }),
        ...shippersFirst(system.repos, store.deploys).map((repo, index) =>
          repoItem(repo, store, {
            place: spot.repo(index),
            small: true,
            press: () => this.#go({ systemId, repoId: repo.id }),
          }),
        ),
      ];
    });
    if (this.#terminals.lock.offered && systems.length > 0) {
      const place = terminalsPlace(systems.map(({ repos }) => repos.length));
      const press = () => this.#go({ terminals: { id: null } });
      items.push(terminalsItem(this.#terminals, { place, press }));
    }
    const { services } = store;
    const connections = services.status === 'ready' ? services.value.connections : [];
    const calls = systemLinks(systems, connections).map(({ from, to }) => ({
      from: `system ${from}`,
      to: `system ${to}`,
      moving: true,
    }));
    const ships = systems.flatMap(({ id, repos }) =>
      repos.flatMap((repo): GraphWire[] => {
        const deploys = deploysOf(store.deploys, repo.id);
        if (deploys.length === 0) return [];
        const shipping = worstShipping(deploys);
        const color = shippingColors[shipping];
        const moving = shipping === 'waiting';
        return [{ from: repoItemId(repo.id), to: `system ${id}`, color, moving }];
      }),
    );
    this.#graph.rebuild(items, [...calls, ...ships]);
    this.#title.redraw();
  }

  move(columns: number, rows: number): string | null {
    return this.#graph.move(columns, rows);
  }

  open(): boolean {
    return this.#graph.open();
  }

  focusedPlace(): Place | null {
    return this.#graph.focused?.place ?? null;
  }

  animate(seconds: number): void {
    this.#graph.animate(seconds);
  }

  redraw(): void {
    this.#graph.redraw();
    this.#title.redraw();
  }

  #heading(): { name: string; facts: string } {
    const { workspace } = this.#store;
    if (workspace.status !== 'ready') return { name: '', facts: '' };
    const facts = cloudProblem(this.#store) ?? 'Systems and the repos that ship to them';
    return { name: safeLine(workspace.value.name), facts };
  }
}

/** Says when a cloud is missing, so its absent services are not mistaken for none. */
export function cloudProblem({ services, staleSince }: WorkspaceStore): string | null {
  if (staleSince !== null) {
    const time = new Date(staleSince).toLocaleTimeString([], { timeStyle: 'short' });
    return `Couldn't update. Showing ${time}`;
  }
  if (services.status === 'failed') return "Couldn't load services. Choose Reload to try again.";
  if (services.status !== 'ready' || services.value.unreachable.length === 0) return null;
  return safeLine(`Couldn't reach ${services.value.unreachable.join(', ')}`);
}
