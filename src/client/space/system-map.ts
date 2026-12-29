import { Group } from 'three';
import type { WorkspaceStore } from '../data/store.ts';
import {
  healthText,
  pullRequestText,
  systemLinks,
  worstHealth,
  type SystemParts,
} from '../data/systems.ts';
import type { Panel } from '../panels/panel.ts';
import { createTitle } from '../panels/toolbar.ts';
import { safeLine } from '../text/safe.ts';
import { around, systemPlace, type Place } from './layout.ts';
import { Node } from './node.ts';
import type { View } from './view.ts';
import { Wires } from './wires.ts';

/** The first screen: every system as a node, wired to the ones it talks to. */
export class SystemMap implements View {
  readonly group = new Group();
  readonly #store: WorkspaceStore;
  readonly #textScale: () => number;
  readonly #open: (systemId: string) => void;
  readonly #wires = new Wires();
  readonly #title: Panel;
  #systems: SystemParts[] = [];
  #nodes: Node[] = [];
  #focus: number | null = null;

  constructor(store: WorkspaceStore, textScale: () => number, open: (systemId: string) => void) {
    this.#store = store;
    this.#textScale = textScale;
    this.#open = open;
    this.#title = createTitle(() => this.#heading());
    this.#title.moveTo(around(0, 0.4, 2));
    this.group.add(this.#wires.group, this.#title.mesh);
  }

  rebuild(systems: SystemParts[]): void {
    const focused = this.#systems[this.#focus ?? -1]?.id;
    for (const node of this.#nodes) node.dispose();
    this.#wires.clear();
    this.#systems = systems;
    const index = systems.findIndex((system) => system.id === focused);
    this.#focus = index < 0 ? null : index;
    this.#nodes = systems.map((system, at) =>
      this.#createNode(system, at).moveTo(systemPlace(at, systems.length)),
    );
    for (const node of this.#nodes) this.group.add(node.panel.mesh);
    const { services } = this.#store;
    const connections = services.status === 'ready' ? services.value.connections : [];
    for (const { from, to } of systemLinks(systems, connections)) {
      const [start, end] = [from, to].map(
        (id) => this.#nodes[systems.findIndex((system) => system.id === id)],
      );
      if (start && end) this.#wires.connect(start.center, end.center, 0.17);
    }
    this.#title.redraw();
  }

  move(columns: number, rows: number): string | null {
    const count = this.#systems.length;
    if (count === 0) return null;
    this.#focus = this.#focus === null ? 0 : (this.#focus + columns + rows + count) % count;
    this.redraw();
    const system = this.#systems[this.#focus];
    return system ? `${system.name}. ${this.#facts(system).join('. ')}` : null;
  }

  open(): boolean {
    const system = this.#systems[this.#focus ?? -1];
    if (system) this.#open(system.id);
    return system !== undefined;
  }

  focusedPlace(): Place | null {
    return this.#focus === null ? null : systemPlace(this.#focus, this.#systems.length);
  }

  animate(seconds: number): void {
    for (const node of this.#nodes) node.animate(seconds);
    this.#wires.animate(seconds);
  }

  redraw(): void {
    for (const node of this.#nodes) node.panel.redraw();
    this.#title.redraw();
  }

  #createNode(system: SystemParts, index: number): Node {
    const health = worstHealth(system.services);
    return new Node({
      kind: 'system',
      width: 0.62,
      health,
      label: () => ({ name: safeLine(system.name), lines: this.#facts(system), health }),
      isFocused: () => this.#focus === index,
      textScale: this.#textScale,
      press: () => this.#open(system.id),
    });
  }

  #facts({ services, repos }: SystemParts): string[] {
    const { status } = this.#store.services;
    const health = {
      loading: 'Loading services…',
      failed: "Couldn't load services",
      ready: healthText(services),
    }[status];
    return [health, pullRequestText(repos, this.#store.pullRequests)];
  }

  #heading(): { name: string; facts: string } {
    const { workspace } = this.#store;
    if (workspace.status !== 'ready') return { name: '', facts: '' };
    return { name: safeLine(workspace.value.name), facts: cloudProblem(this.#store) ?? 'Systems' };
  }
}

/** Says when a cloud is missing, so its absent services are not mistaken for none. */
export function cloudProblem({ services }: WorkspaceStore): string | null {
  if (services.status === 'failed') return "Couldn't load services. Choose Reload to try again.";
  if (services.status !== 'ready' || services.value.unreachable.length === 0) return null;
  return safeLine(`Couldn't reach ${services.value.unreachable.join(', ')}`);
}
