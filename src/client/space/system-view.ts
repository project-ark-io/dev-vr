import { Group } from 'three';
import type { WorkspaceStore } from '../data/store.ts';
import { healthText, pullRequestText, type SystemParts } from '../data/systems.ts';
import type { Panel } from '../panels/panel.ts';
import { createTitle } from '../panels/toolbar.ts';
import { safeLine } from '../text/safe.ts';
import { Columns } from './columns.ts';
import { around, systemLayout, type Place } from './layout.ts';
import { ServiceNodes } from './service-nodes.ts';
import { cloudProblem } from './system-map.ts';
import type { View } from './view.ts';

/** Inside one system: its services wired together, beside the pull requests of its repos. */
export class SystemView implements View {
  readonly group = new Group();
  readonly #store: WorkspaceStore;
  readonly #columns: Columns;
  readonly #services: ServiceNodes;
  readonly #title: Panel;
  #system: SystemParts | null = null;

  constructor(store: WorkspaceStore, textScale: () => number) {
    this.#store = store;
    this.#columns = new Columns(this.group, store, textScale);
    this.#services = new ServiceNodes(
      textScale,
      (serviceId) => void store.go({ ...store.spot, serviceId }),
    );
    this.#title = createTitle(() => this.#heading());
    this.#title.moveTo(around(0, 0.46, 1.9));
    this.group.add(this.#services.group, this.#title.mesh);
  }

  /** Keeps the focus and pages when it is the same system with newer services. */
  show(system: SystemParts): void {
    const same = this.#system?.id === system.id;
    this.#system = system;
    const { services } = this.#store;
    const connections = services.status === 'ready' ? services.value.connections : [];
    if (!same) this.#services.leave();
    this.#services.rebuild(system.services, connections, (columns) => {
      const layout = systemLayout(columns, system.repos.length);
      this.#columns.rebuild(system.repos, layout.repoYaw);
      return layout.servicePlace;
    });
    this.#title.redraw();
  }

  forget(): void {
    this.#system = null;
  }

  updateRepo(repoId: string): void {
    this.#columns.rebuildRepo(repoId);
    this.#title.redraw();
  }

  move(columns: number, rows: number): string | null {
    const services = this.#services;
    if (!services.focused && !this.#columns.focus) {
      if (!services.enter('left')) return this.#toColumns(1);
    } else if (services.focused) {
      if (!services.move(columns, rows)) return this.#toColumns(columns);
    } else {
      const before = this.#columns.focus?.column ?? 0;
      this.#columns.moveFocus(columns, rows);
      const after = this.#columns.focus?.column ?? 0;
      const wrapped = columns > 0 ? after <= before : columns < 0 && after >= before;
      if (wrapped && services.enter(columns > 0 ? 'left' : 'right')) this.#columns.leave();
    }
    return this.#describe();
  }

  open(): boolean {
    const { focused } = this.#services;
    if (focused) {
      void this.#store.go({ ...this.#store.spot, serviceId: focused.id });
      return true;
    }
    const card = this.#columns.focused;
    if (card) void this.#store.show({ repoId: card.repoId, number: card.number });
    return card !== null;
  }

  focusedPlace(): Place | null {
    return this.#services.focusedPlace() ?? this.#columns.focusedPlace();
  }

  animate(seconds: number): void {
    this.#services.animate(seconds);
  }

  redraw(): void {
    this.#columns.redraw();
    this.#services.redraw();
    this.#title.redraw();
  }

  /** From the services to the nearest pull requests, or around to the other end without any. */
  #toColumns(direction: number): string | null {
    const { focused } = this.#services;
    this.#services.leave();
    if (!this.#columns.enter(direction < 0 ? 'right' : 'left') && focused) {
      this.#services.enter(direction < 0 ? 'right' : 'left');
    }
    return this.#describe();
  }

  #describe(): string | null {
    return this.#services.describe() || this.#columns.describe() || null;
  }

  #heading(): { name: string; facts: string } {
    if (!this.#system) return { name: '', facts: '' };
    const { name, services, repos } = this.#system;
    const health =
      this.#store.services.status === 'loading' ? 'Loading services…' : healthText(services);
    const facts = `${health} · ${pullRequestText(repos, this.#store.pullRequests)}`;
    return { name: safeLine(name), facts: cloudProblem(this.#store) ?? facts };
  }
}
