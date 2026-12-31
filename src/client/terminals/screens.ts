import type { Group } from 'three';
import { home, type Spot, type WorkspaceStore } from '../data/store.ts';
import type { Panel } from '../panels/panel.ts';
import { eyeHeight } from '../space/layout.ts';
import { createTerminalPanel, describeDraft, liveText } from './panel.ts';
import type { TerminalStore } from './store.ts';
import { TerminalView } from './view.ts';

export interface TerminalControls {
  unlock: () => void;
  stopAsking: () => void;
  type: () => void;
}

interface Parts {
  store: WorkspaceStore;
  terminals: TerminalStore;
  controls: TerminalControls;
  space: Group;
  textScale: () => number;
}

const listEveryMs = 5000;

/** Shows the list of terminals or the open one, and keeps whichever is showing up to date. */
export class TerminalScreens {
  readonly view: TerminalView;
  readonly type: () => void;
  readonly #panel: Panel;
  readonly #parts: Parts;

  constructor(parts: Parts, announce: (text: string) => void) {
    this.#parts = parts;
    const { store, terminals, controls, textScale } = parts;
    this.type = controls.type;
    this.view = new TerminalView(terminals, {
      open: (id) => void store.go({ ...home, terminals: { id } }),
      unlock: controls.unlock,
      stopAsking: controls.stopAsking,
      textScale,
    });
    this.#panel = createTerminalPanel(terminals, {
      close: () => void store.go({ ...home, terminals: { id: null } }),
      type: controls.type,
      send: (thenEnter) =>
        void terminals.send(thenEnter).then((sent) => announce(sent ? 'Sent' : 'Not confirmed')),
    });
    this.#panel.moveTo({ x: 0, y: eyeHeight + 0.06, z: -1.25, yaw: 0, pitch: 0 });
    terminals.subscribe((change) => {
      const { spot } = store;
      if (change === 'lock' || change === 'list') {
        this.view.rebuild();
        if (spot.terminals) this.show(spot);
      }
      if (spot.terminals?.id) this.#panel.redraw();
      if (change === 'draft' && terminals.draft) {
        announce(`Ready to send: ${describeDraft(terminals.draft)}`);
      }
      if (change === 'live') {
        const { live, watched, problem } = terminals;
        const stopped = ['Live typing stopped', problem].filter((part) => part).join('. ');
        announce(live.id && watched ? liveText(watched.name) : stopped);
      }
    });
    setInterval(() => {
      if (store.spot.terminals?.id === null && !document.hidden) void terminals.loadList();
    }, listEveryMs);
    document.addEventListener('visibilitychange', () => {
      if (!store.spot.terminals?.id) return;
      if (document.hidden) {
        terminals.live.stop();
        terminals.pause();
      } else void terminals.checkLock().then(() => terminals.resume());
    });
  }

  load(): Promise<void> {
    return this.#parts.terminals.checkLock();
  }

  describe(): string {
    const { terminals, store } = this.#parts;
    const { watched } = terminals;
    return store.spot.terminals?.id && watched
      ? `Opened ${watched.name}`
      : `Terminals. ${this.view.describe()}`;
  }

  /**
   * A terminal that is locked or gone falls back to the list, which says why. Returns false then,
   * because the list has already been shown instead.
   */
  show(spot: Spot): boolean {
    const { terminals, store, space } = this.#parts;
    const { lock, list } = terminals;
    const id = spot.terminals?.id ?? null;
    const isGone = list.status === 'ready' && !list.value.some((item) => item.id === id);
    if (id && lock.offered && (!lock.open || isGone)) {
      void store.go({ ...home, terminals: { id: null } });
      return false;
    }
    terminals.watch(id);
    if (id) space.add(this.#panel.redraw().mesh);
    else this.#panel.mesh.removeFromParent();
    return true;
  }
}
