import { Group } from 'three';
import type { Terminal } from '../../model/schema.ts';
import { createMessage, createTitle } from '../panels/toolbar.ts';
import type { Panel } from '../panels/panel.ts';
import { colors } from '../panels/theme.ts';
import { Graph, type GraphItem } from '../space/graph.ts';
import { around, eyeHeight, gridPlace, type Place } from '../space/layout.ts';
import type { View } from '../space/view.ts';
import { safeLine } from '../text/safe.ts';
import { approveAddress, askText, createNumber } from './number.ts';
import type { TerminalStore } from './store.ts';

export interface TerminalViewActions {
  open: (id: string) => void;
  unlock: () => void;
  stopAsking: () => void;
  textScale: () => number;
}

/** Every open terminal, or what has to happen before they can be shown. */
export class TerminalView implements View {
  readonly group = new Group();
  readonly #store: TerminalStore;
  readonly #actions: TerminalViewActions;
  readonly #graph: Graph;
  readonly #title: Panel;
  #message: Panel | null = null;

  constructor(store: TerminalStore, actions: TerminalViewActions) {
    this.#store = store;
    this.#actions = actions;
    this.#graph = new Graph(actions.textScale);
    this.#title = createTitle(() => ({ name: 'Terminals', facts: this.describe() }));
    this.#title.moveTo(around(0, 0.49, 1.9));
    this.group.add(this.#graph.group, this.#title.mesh);
  }

  rebuild(): void {
    const { lock, list, asking } = this.#store;
    const terminals = lock.open && list.status === 'ready' ? list.value : [];
    this.#graph.rebuild(
      terminals.map((terminal, index) => this.#item(terminal, gridPlace(index, terminals.length))),
      [],
    );
    this.#title.redraw();
    this.#message?.dispose();
    this.#message = null;
    if (terminals.length > 0) return;
    const canUnlock = lock.offered && lock.ready && !lock.open;
    const press = canUnlock ? this.#actions.unlock : null;
    this.#message = asking
      ? createNumber(asking, this.#actions.stopAsking)
      : createMessage(this.describe(), press, 'Unlock');
    this.#message.moveTo({ x: 0, y: eyeHeight, z: -1.6, yaw: 0, pitch: 0 });
    this.group.add(this.#message.mesh);
  }

  describe(): string {
    const { lock, list, asking } = this.#store;
    if (!lock.offered) return 'This workspace has no terminals';
    if (!lock.ready) return `Add your phone first, at ${approveAddress()}`;
    if (asking) return askText(asking);
    if (!lock.open) return 'Terminals are locked';
    if (list.status === 'loading') return 'Loading terminals…';
    if (list.status === 'failed') return "Couldn't load terminals";
    return list.value.length ? `${list.value.length} open` : 'No terminals are open';
  }

  move(columns: number, rows: number): string | null {
    return this.#graph.move(columns, rows);
  }

  open(): boolean {
    if (this.#graph.open()) return true;
    const { lock, asking } = this.#store;
    if (lock.ready && !lock.open && !asking) this.#actions.unlock();
    return false;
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

  #item({ id, name, program, repo, branch }: Terminal, place: Place): GraphItem {
    const where = [repo, branch].filter((part) => part).join(' · ') || 'No repo';
    return {
      id,
      kind: 'terminal',
      condition: () => ({ above: ['thriving'], below: [] }),
      small: false,
      place,
      press: () => this.#actions.open(id),
      label: () => ({
        name: safeLine(name),
        lines: [safeLine(program), safeLine(where)],
        color: colors.line,
        health: null,
      }),
      describe: () => `${name}. Terminal. Running ${program}. ${where}`,
    };
  }
}
