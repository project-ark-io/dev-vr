import { Group } from 'three';
import { shippersFirst, shippingOf } from '../data/shipping.ts';
import type { Spot, WorkspaceStore } from '../data/store.ts';
import { healthText, serviceColumns, type SystemParts } from '../data/systems.ts';
import type { Panel } from '../panels/panel.ts';
import { colors, shippingColors } from '../panels/theme.ts';
import { createTitle } from '../panels/toolbar.ts';
import { safeLine } from '../text/safe.ts';
import { Graph, type GraphWire } from './graph.ts';
import { repoItem, repoItemId, serviceItem, serviceItemId } from './items.ts';
import { around, systemLayout, type Place } from './layout.ts';
import { cloudProblem } from './system-map.ts';
import type { View } from './view.ts';

type Go = (spot: Partial<Spot>) => void;

/** Inside one system: its repos on the left, wired to the services each one ships to. */
export class SystemView implements View {
  readonly group = new Group();
  readonly #store: WorkspaceStore;
  readonly #go: Go;
  readonly #graph: Graph;
  readonly #title: Panel;
  #system: SystemParts | null = null;

  constructor(store: WorkspaceStore, textScale: () => number, go: Go) {
    this.#store = store;
    this.#go = go;
    this.#graph = new Graph(textScale);
    this.#title = createTitle(() => this.#heading());
    this.#title.moveTo(around(0, 0.49, 1.9));
    this.group.add(this.#graph.group, this.#title.mesh);
  }

  show(system: SystemParts): void {
    if (this.#system?.id !== system.id) this.#graph.leave();
    this.#system = system;
    const { services, deploys } = this.#store;
    const connections = services.status === 'ready' ? services.value.connections : [];
    const links = deploys.status === 'ready' ? deploys.value.deploys : [];
    const order = new Map(links.map(({ serviceId }, index) => [serviceId, index]));
    // Services line up with the repos that ship to them, so fewer wires cross.
    const sorted = system.services.toSorted(
      (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || 0,
    );
    const shipsFirst = shippersFirst(system.repos, deploys);
    const layout = systemLayout(shipsFirst.length, (rows) =>
      serviceColumns(sorted, connections, rows).map((column) => column.length),
    );
    const { small, rows } = layout;
    const { id: systemId } = system;
    const repoItems = shipsFirst.map((repo, index) =>
      repoItem(repo, this.#store, {
        place: layout.repo(index),
        small,
        press: () => this.#go({ systemId, repoId: repo.id }),
      }),
    );
    const serviceItems = serviceColumns(sorted, connections, rows).flatMap((column, at) =>
      column.map((service, row) =>
        serviceItem(service, {
          place: layout.service(at, row),
          small,
          press: () => this.#go({ systemId, serviceId: service.id }),
        }),
      ),
    );
    const calls = connections.map(({ from, to }) => ({
      from: serviceItemId(from),
      to: serviceItemId(to),
      color: colors.dim,
    }));
    const shipping = links.map((deploy): GraphWire => {
      const state = shippingOf(deploy);
      return {
        from: repoItemId(deploy.repoId),
        to: serviceItemId(deploy.serviceId),
        color: shippingColors[state],
        moving: state === 'waiting',
      };
    });
    this.#graph.rebuild([...repoItems, ...serviceItems], [...calls, ...shipping]);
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
    if (!this.#system) return { name: '', facts: '' };
    const { name, services, repos } = this.#system;
    const loading = this.#store.services.status === 'loading';
    const health = loading ? 'Loading services…' : healthText(services);
    const facts = `${repos.length} ${repos.length === 1 ? 'repo' : 'repos'} · ${health}`;
    return { name: safeLine(name), facts: cloudProblem(this.#store) ?? facts };
  }
}
