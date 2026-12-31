import type { App } from './app.ts';
import type { WorkspaceStore } from './data/store.ts';
import type { Stage } from './space/stage.ts';

type Keys = Record<string, () => void>;

/** Desktop keys. Each move is announced, so the list also works with a screen reader. */
export function connectKeyboard(
  canvas: HTMLElement,
  { app, store, stage }: { app: App; store: WorkspaceStore; stage: Stage },
  announce: (text: string) => void,
): void {
  const lookAtFocus = () => {
    const place = app.view?.focusedPlace();
    stage.look(place?.yaw ?? 0, place?.pitch ?? 0);
  };
  const move = (columns: number, rows: number) => {
    const text = app.view?.move(columns, rows);
    if (!text) return;
    announce(text);
    lookAtFocus();
  };
  const back = () => {
    app.close();
    lookAtFocus();
  };
  const browsing: Keys = {
    ArrowLeft: () => move(-1, 0),
    ArrowRight: () => move(1, 0),
    ArrowUp: () => move(0, -1),
    ArrowDown: () => move(0, 1),
    Enter: () => {
      if (store.spot.terminals?.id) app.type();
      else if (app.view?.open()) stage.look(0, 0);
    },
    t: () => {
      if (!store.spot.terminals?.id) app.tend();
    },
    Escape: back,
  };
  const reading: Keys = {
    ArrowLeft: () => app.detail.select(app.detail.reader.tab - 1),
    ArrowRight: () => app.detail.select(app.detail.reader.tab + 1),
    ArrowUp: () => app.detail.scrollBy(-1),
    ArrowDown: () => app.detail.scrollBy(1),
    PageUp: () => app.detail.page(-1),
    PageDown: () => app.detail.page(1),
    Escape: back,
  };
  const always: Keys = { '-': () => app.changeText(-1), '+': () => app.changeText(1) };
  canvas.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const keys = { ...always, ...(store.open ? reading : browsing) };
    const action = Object.hasOwn(keys, event.key) ? keys[event.key] : undefined;
    if (!action) return;
    event.preventDefault();
    action();
  });
}
