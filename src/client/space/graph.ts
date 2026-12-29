import { Group } from 'three';
import { colors } from '../panels/theme.ts';
import type { Place } from './layout.ts';
import { Node, type NodeOptions } from './node.ts';
import { Wires } from './wires.ts';

export interface GraphItem extends Omit<NodeOptions, 'isFocused' | 'textScale'> {
  id: string;
  place: Place;
  describe: () => string;
}

export interface GraphWire {
  from: string;
  to: string;
  color?: string;
  /** Dots travel along it. */
  moving?: boolean;
}

/** Nodes and wires you can move between with the arrow keys, by where they are. */
export class Graph {
  readonly group = new Group();
  readonly #textScale: () => number;
  readonly #wires = new Wires();
  readonly #nodes = new Map<string, Node>();
  #items: GraphItem[] = [];
  #focus: string | null = null;

  constructor(textScale: () => number) {
    this.#textScale = textScale;
    this.group.add(this.#wires.group);
  }

  /** Keeps the focus if that item is still there. */
  rebuild(items: GraphItem[], wires: GraphWire[]): void {
    for (const node of this.#nodes.values()) node.dispose();
    this.#nodes.clear();
    this.#wires.clear();
    this.#items = items;
    if (!this.focused) this.#focus = null;
    for (const item of items) {
      const isFocused = () => this.#focus === item.id;
      const node = new Node({ ...item, isFocused, textScale: this.#textScale });
      this.#nodes.set(item.id, node.moveTo(item.place));
      this.group.add(node.panel.mesh);
    }
    for (const { from, to, color = colors.dim, moving = false } of wires) {
      const [start, end] = [this.#nodes.get(from), this.#nodes.get(to)];
      if (start && end && start !== end) this.#wires.connect({ start, end, color, moving });
    }
  }

  get focused(): GraphItem | null {
    return this.#items.find(({ id }) => id === this.#focus) ?? null;
  }

  leave(): void {
    this.#focus = null;
  }

  move(columns: number, rows: number): string | null {
    const from = this.focused;
    const next = from ? nearest(this.#items, from, { columns, rows }) : this.#items[0];
    if (!next) return null;
    this.#focus = next.id;
    this.redraw();
    return next.describe();
  }

  open(): boolean {
    const item = this.focused;
    item?.press();
    return item !== null;
  }

  animate(seconds: number): void {
    for (const node of this.#nodes.values()) node.animate(seconds);
    this.#wires.animate(seconds);
  }

  redraw(): void {
    for (const node of this.#nodes.values()) node.panel.redraw();
  }
}

/** The closest item in that direction, preferring ones straight ahead over ones to the side. */
export function nearest<Item extends { place: Pick<Place, 'yaw' | 'pitch'> }>(
  items: Item[],
  from: Item,
  { columns, rows }: { columns: number; rows: number },
): Item | null {
  let best: Item | null = null;
  let shortest = Infinity;
  for (const item of items) {
    const right = from.place.yaw - item.place.yaw;
    const down = from.place.pitch - item.place.pitch;
    const ahead = right * columns + down * rows;
    const aside = Math.abs(right * rows) + Math.abs(down * columns);
    if (ahead < 0.02) continue;
    const distance = ahead + aside * 1.5;
    if (distance < shortest) [best, shortest] = [item, distance];
  }
  return best;
}
