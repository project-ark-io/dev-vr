import type { Place } from './layout.ts';

/** A screen you move around with the arrow keys: the map, or one system. */
export interface View {
  /** Returns what to announce, or null when there is nowhere to go. */
  move(columns: number, rows: number): string | null;
  /** Opens whatever has the focus. Returns false when nothing does. */
  open(): boolean;
  focusedPlace(): Place | null;
  animate(seconds: number): void;
  redraw(): void;
}
