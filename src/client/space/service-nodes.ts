import { Group } from 'three';
import type { Connection, Service } from '../../model/schema.ts';
import { healthLabels, serviceColumns } from '../data/systems.ts';
import { safeLine } from '../text/safe.ts';
import type { Place } from './layout.ts';
import { Node } from './node.ts';
import { Wires } from './wires.ts';

export const kindLabels: Record<Service['kind'], string> = {
  compute: 'Server',
  function: 'Function',
  database: 'Database',
  queue: 'Queue',
  storage: 'File storage',
  other: 'Other service',
};

type PlaceOf = (column: number, row: number, rows: number) => Place;

/** One system's services as nodes, callers on the left. */
export class ServiceNodes {
  readonly group = new Group();
  readonly #textScale: () => number;
  readonly #open: (serviceId: string) => void;
  readonly #wires = new Wires();
  readonly #nodes = new Map<string, Node>();
  #columns: Service[][] = [];
  #placeOf: PlaceOf | null = null;
  #focused: Service | null = null;

  constructor(textScale: () => number, open: (serviceId: string) => void) {
    this.#textScale = textScale;
    this.#open = open;
    this.group.add(this.#wires.group);
  }

  get focused(): Service | null {
    return this.#focused;
  }

  rebuild(services: Service[], connections: Connection[], placing: (columns: number) => PlaceOf) {
    for (const node of this.#nodes.values()) node.dispose();
    this.#nodes.clear();
    this.#wires.clear();
    this.#focused = services.find((service) => service.id === this.#focused?.id) ?? null;
    this.#columns = serviceColumns(services, connections);
    const placeOf = placing(this.#columns.length);
    this.#placeOf = placeOf;
    this.#columns.forEach((column, at) =>
      column.forEach((service, row) => {
        const node = this.#createNode(service).moveTo(placeOf(at, row, column.length));
        this.#nodes.set(service.id, node);
        this.group.add(node.panel.mesh);
      }),
    );
    for (const { from, to } of connections) {
      const [start, end] = [this.#nodes.get(from), this.#nodes.get(to)];
      if (start && end && start !== end) this.#wires.connect(start.center, end.center, 0.13);
    }
  }

  /** Puts the focus on the first or last column. Returns false when there are no services. */
  enter(from: 'left' | 'right'): boolean {
    this.#focused = this.#columns.at(from === 'left' ? 0 : -1)?.[0] ?? null;
    this.redraw();
    return this.#focused !== null;
  }

  leave(): void {
    this.#focused = null;
    this.redraw();
  }

  /** Returns false at the left or right end, so the focus can move on. */
  move(columns: number, rows: number): boolean {
    const { column, row } = this.#position();
    const target = this.#columns[column + columns];
    if (!target) return false;
    this.#focused = target[Math.max(0, Math.min(row + rows, target.length - 1))] ?? null;
    this.redraw();
    return true;
  }

  describe(): string {
    const service = this.#focused;
    return service
      ? `${service.name}. ${kindLabels[service.kind]}. ${healthLabels[service.health]}`
      : '';
  }

  focusedPlace(): Place | null {
    const { column, row } = this.#position();
    const rows = this.#columns[column]?.length;
    return rows && this.#placeOf ? this.#placeOf(column, row, rows) : null;
  }

  animate(seconds: number): void {
    for (const node of this.#nodes.values()) node.animate(seconds);
    this.#wires.animate(seconds);
  }

  redraw(): void {
    for (const node of this.#nodes.values()) node.panel.redraw();
  }

  #position(): { column: number; row: number } {
    const service = this.#focused;
    const column = this.#columns.findIndex((items) => service && items.includes(service));
    return { column, row: service ? (this.#columns[column]?.indexOf(service) ?? -1) : -1 };
  }

  #createNode(service: Service): Node {
    const { id, name, kind, health } = service;
    return new Node({
      kind,
      width: 0.48,
      health,
      label: () => ({
        name: safeLine(name),
        lines: [healthLabels[health], kindLabels[kind]],
        health,
      }),
      isFocused: () => this.#focused?.id === id,
      textScale: this.#textScale,
      press: () => this.#open(id),
    });
  }
}
