import type { PullRequestDetail } from '../../model/schema.ts';
import type { Load } from '../data/store.ts';
import { drawBox, drawText } from './draw.ts';
import {
  bottom,
  drawControls,
  drawFiles,
  drawHeading,
  drawRows,
  sidebar,
  top,
  type DetailActions,
} from './detail-parts.ts';
import { Panel, type Region } from './panel.ts';
import { Reader } from './reader.ts';
import { colors, mono } from './theme.ts';

const size = { width: 1.75, height: 1.08, pixelsPerMetre: 1170 };
const baseText = 24;

/** The open pull request: files on the left, one file or the overview on the right. */
export class DetailPanel {
  readonly panel: Panel;
  readonly reader = new Reader();
  readonly #actions: DetailActions;
  #load: Load<PullRequestDetail> = { status: 'loading' };
  #textScale = 1;
  #dragged = 0;

  constructor(actions: Pick<DetailActions, 'close' | 'retry' | 'changed' | 'moved'>) {
    this.#actions = {
      ...actions,
      select: (tab) => this.select(tab),
      page: (direction) => this.page(direction),
      drag: (pixels) => this.#drag(pixels),
    };
    this.panel = new Panel(size, (context, hovered) => this.#paint(context, hovered));
  }

  get detail(): PullRequestDetail | null {
    return this.#load.status === 'ready' ? this.#load.value : null;
  }

  show(load: Load<PullRequestDetail>): void {
    this.#load = load;
    if (load.status === 'ready') this.reader.open(load.value);
    this.#refit();
  }

  setTextScale(scale: number): void {
    this.#textScale = scale;
    this.#refit();
  }

  select(tab: number): void {
    if (!this.detail || tab < 0 || tab > this.detail.files.length) return;
    this.reader.select(this.detail, tab);
    this.#refit();
    this.#actions.changed();
  }

  page(direction: 1 | -1): void {
    this.reader.page(direction);
    this.panel.redraw();
    this.#actions.moved();
  }

  scrollBy(rows: number): void {
    this.reader.scrollBy(rows);
    this.panel.redraw();
    this.#actions.moved();
  }

  get #rowHeight(): number {
    return Math.round(baseText * this.#textScale * 1.45);
  }

  #drag(pixels: number): void {
    this.#dragged += pixels;
    const rows = Math.trunc(this.#dragged / this.#rowHeight);
    if (rows === 0) return;
    this.#dragged -= rows * this.#rowHeight;
    this.scrollBy(-rows);
  }

  /** Wrapping is the slow part, so it runs when content or text size changes, not on each scroll. */
  #refit(): void {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return;
    context.font = `${baseText * this.#textScale}px ${mono}`;
    const letter = context.measureText('0').width;
    const width = size.width * size.pixelsPerMetre - sidebar - 40 - letter * 7;
    const height = size.height * size.pixelsPerMetre - top - bottom;
    const plain = /^[\x20-\x7e]*$/;
    this.reader.layOut(width, Math.floor(height / this.#rowHeight), (text) =>
      plain.test(text) ? text.length * letter : context.measureText(text).width,
    );
    this.panel.redraw();
  }

  #paint(context: CanvasRenderingContext2D, hovered: string | null): Region[] {
    const { width, height } = context.canvas;
    drawBox(context, { x: 0, y: 0, width, height }, colors.panel, colors.line);
    if (this.#load.status !== 'ready') return this.#paintState(context, hovered);
    const view = { context, hovered, actions: this.#actions };
    const detail = this.#load.value;
    return [
      ...drawHeading(view, detail.pullRequest),
      ...drawFiles(view, detail, this.reader.tab),
      ...drawRows(view, this.reader, {
        rowHeight: this.#rowHeight,
        font: `${baseText * this.#textScale}px ${mono}`,
      }),
      ...drawControls(view, this.reader.position),
    ];
  }

  #paintState(context: CanvasRenderingContext2D, hovered: string | null): Region[] {
    const { width, height } = context.canvas;
    const failed = this.#load.status === 'failed';
    const text = failed ? "Couldn't load this pull request" : 'Loading pull request…';
    const line = { x: width / 2, y: height / 2, width: width - 80, size: 44 };
    drawText(context, text, { ...line, align: 'center' });
    return drawHeading({ context, hovered, actions: this.#actions }, null, failed);
  }
}
