import type { PullRequestDetail } from '../../model/schema.ts';
import { fileLines, overviewLines, toRows, type Line, type Row } from '../text/rows.ts';
import type { Measure } from '../text/wrap.ts';

interface View {
  tab: number;
  /** First visible unwrapped line for each tab, so every place survives closing and resizing. */
  lines: Map<number, number>;
}

/** What the open pull request is showing. Tab 0 is the overview; the others are files. */
export class Reader {
  rows: Row[] = [];
  top = 0;
  readonly #views = new Map<string, View>();
  #view: View = { tab: 0, lines: new Map() };
  #lines: Line[] = [];
  #visible = 1;

  get tab(): number {
    return this.#view.tab;
  }

  get position(): string {
    const last = Math.min(this.top + this.#visible, this.rows.length);
    return `Rows ${this.top + 1}–${last} of ${this.rows.length}`;
  }

  open(detail: PullRequestDetail): void {
    const { id } = detail.pullRequest;
    this.#view = this.#views.get(id) ?? { tab: 0, lines: new Map() };
    this.#views.set(id, this.#view);
    this.select(detail, Math.min(this.#view.tab, detail.files.length));
  }

  select(detail: PullRequestDetail, tab: number): void {
    const file = detail.files[tab - 1];
    this.#view.tab = file ? tab : 0;
    this.#lines = file ? fileLines(file) : overviewLines(detail);
  }

  layOut(width: number, visible: number, measure: Measure): void {
    this.rows = toRows(this.#lines, width, measure);
    this.#visible = visible;
    const line = this.#view.lines.get(this.tab) ?? 0;
    this.#scrollTo(this.rows.findIndex((row) => row.line >= line));
  }

  scrollBy(rows: number): void {
    this.#scrollTo(this.top + rows);
    this.#view.lines.set(this.tab, this.rows[this.top]?.line ?? 0);
  }

  page(direction: 1 | -1): void {
    this.scrollBy(direction * Math.max(1, this.#visible - 2));
  }

  forget(): void {
    this.#views.clear();
  }

  #scrollTo(row: number): void {
    this.top = Math.max(0, Math.min(row, this.rows.length - this.#visible));
  }
}
