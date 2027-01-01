import { Group } from 'three';
import type { Spot } from '../data/store.ts';
import { tendText, type Task, type TendList } from '../data/tend.ts';
import type { Health } from '../data/systems.ts';
import { drawBox, drawButton, drawHealth, drawText } from '../panels/draw.ts';
import { Panel, type Region } from '../panels/panel.ts';
import { colors, healthColors } from '../panels/theme.ts';
import { safeLine } from '../text/safe.ts';
import { around, type Place } from './layout.ts';
import type { View } from './view.ts';

export interface TendActions {
  list: () => TendList;
  go: (spot: Partial<Spot>) => void;
  close: () => void;
  textScale: () => number;
}

const size = { width: 1.3, height: 0.9, pixelsPerMetre: 1100 };
const shown = 6;
const firstRow = 170;
const rowHeight = 134;
/** The same marks as health, since they mean the same: struggling or gone. */
const marks: Record<Task['care'], Health> = {
  wilting: 'degraded',
  rotting: 'down',
  dormant: 'unknown',
};

/** Everything that needs tending, worst first. Each row goes straight to it. */
export class TendView implements View {
  readonly group = new Group();
  readonly #panel: Panel;
  readonly #actions: TendActions;
  readonly #place = around(0, 0, 1.4);
  #focus: number | null = null;
  #page = 0;

  constructor(actions: TendActions) {
    this.#actions = actions;
    this.#panel = new Panel(size, (context, hovered) => this.#draw(context, hovered));
    this.group.add(this.#panel.moveTo(this.#place).mesh);
  }

  /** Starts at the top again. */
  leave(): void {
    this.#focus = null;
    this.#page = 0;
  }

  move(_columns: number, rows: number): string | null {
    const { tasks } = this.#actions.list();
    if (tasks.length === 0 || rows === 0) return null;
    const next = this.#focus === null ? 0 : this.#focus + rows;
    this.#focus = Math.max(0, Math.min(tasks.length - 1, next));
    this.#page = Math.floor(this.#focus / shown);
    this.redraw();
    const task = tasks[this.#focus];
    return task ? `${task.name}. ${task.text}. ${this.#focus + 1} of ${tasks.length}` : null;
  }

  open(): boolean {
    const task = this.#focus === null ? undefined : this.#actions.list().tasks[this.#focus];
    if (task) this.#actions.go(task.spot);
    return task !== undefined;
  }

  focusedPlace(): Place {
    return this.#place;
  }

  animate(): void {}

  redraw(): void {
    this.#panel.redraw();
  }

  describe(): string {
    return `Needs tending. ${tendText(this.#actions.list())}`;
  }

  #draw(context: CanvasRenderingContext2D, hovered: string | null): Region[] {
    const { width, height } = context.canvas;
    const list = this.#actions.list();
    const pages = Math.max(1, Math.ceil(list.tasks.length / shown));
    // The list can get shorter while it is open.
    this.#page = Math.min(this.#page, pages - 1);
    drawBox(context, { x: 0, y: 0, width, height }, colors.panel, colors.line);
    const line = { x: 40, width: width - 480 };
    drawText(context, 'Needs tending', { ...line, y: 58, size: 48, color: colors.line });
    drawText(context, tendText(list), { ...line, y: 116, size: 30, color: colors.quiet });
    const button = { y: 28, width: 190, height: 100 };
    const close = { x: width - 220, ...button };
    const regions = [
      drawButton(context, hovered, {
        ...{ id: 'close', label: 'Close', size: 34 },
        box: close,
        press: this.#actions.close,
      }),
    ];
    if (pages > 1) {
      const box = { ...close, x: close.x - 210 };
      const press = () => {
        this.#page = (this.#page + 1) % pages;
        this.#focus = null;
        this.redraw();
      };
      const label = `${this.#page + 1}/${pages} · Next`;
      regions.push(drawButton(context, hovered, { id: 'page', label, box, size: 30, press }));
    }
    const first = this.#page * shown;
    const rows = list.tasks
      .slice(first, first + shown)
      .map((task, index) => this.#drawTask(context, hovered, { task, at: first + index, index }));
    return [...regions, ...rows];
  }

  #drawTask(
    context: CanvasRenderingContext2D,
    hovered: string | null,
    { task, at, index }: { task: Task; at: number; index: number },
  ): Region {
    const { width } = context.canvas;
    const id = `task ${at}`;
    const box = { x: 30, y: firstRow + index * rowHeight, width: width - 60, height: 124 };
    const outline = this.#focus === at ? colors.focus : undefined;
    drawBox(context, box, id === hovered ? colors.hover : colors.raised, outline);
    const mark = marks[task.care];
    drawHealth(context, mark, { x: 84, y: box.y + 62, radius: 20 });
    const line = { x: 130, width: width - 190 };
    const scale = this.#actions.textScale();
    drawText(context, safeLine(task.name), { ...line, y: box.y + 38, size: 36 * scale });
    const text = `${task.care === 'rotting' ? 'Rotting' : 'Wilting'} · ${task.text}`;
    const color = healthColors[mark];
    drawText(context, safeLine(text), { ...line, y: box.y + 88, size: 28 * scale, color });
    return { id, ...box, press: () => this.#actions.go(task.spot) };
  }
}
