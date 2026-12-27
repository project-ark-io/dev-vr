import type { App } from './app.ts';
import { readiness, readinessLabels, statusText } from './data/readiness.ts';
import type { WorkspaceStore } from './data/store.ts';
import type { Stage } from './space/stage.ts';

type Keys = Record<string, () => void>;

/** Desktop keys. Each move is announced, so the list also works with a screen reader. */
export function connectKeyboard(
  canvas: HTMLElement,
  { app, store, stage }: { app: App; store: WorkspaceStore; stage: Stage },
  announce: (text: string) => void,
): void {
  const move = (columns: number, rows: number) => {
    const card = app.columns.moveFocus(columns, rows);
    if (!card) return;
    const state = readinessLabels[readiness(card)];
    announce(`${app.columns.describe()}: ${card.title}. ${state}. ${statusText(card)}`);
    const place = app.columns.focusedPlace();
    if (place) stage.look(place.yaw, place.pitch);
  };
  const browsing: Keys = {
    ArrowLeft: () => move(-1, 0),
    ArrowRight: () => move(1, 0),
    ArrowUp: () => move(0, -1),
    ArrowDown: () => move(0, 1),
    Enter: () => {
      const card = app.columns.focused;
      if (!card) return;
      stage.look(0, 0);
      void store.show({ repoId: card.repoId, number: card.number });
    },
  };
  const reading: Keys = {
    ArrowLeft: () => app.detail.select(app.detail.reader.tab - 1),
    ArrowRight: () => app.detail.select(app.detail.reader.tab + 1),
    ArrowUp: () => app.detail.scrollBy(-1),
    ArrowDown: () => app.detail.scrollBy(1),
    PageUp: () => app.detail.page(-1),
    PageDown: () => app.detail.page(1),
    Escape: () => {
      app.close();
      const place = app.columns.focusedPlace();
      if (place) stage.look(place.yaw, place.pitch);
    },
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
