import type { PullRequest, PullRequestDetail } from '../../model/schema.ts';
import { readiness, readinessLabels, statusText } from '../data/readiness.ts';
import { safeLine } from '../text/safe.ts';
import { drawBox, drawButton, drawReadiness, drawText } from './draw.ts';
import type { Region } from './panel.ts';
import type { Reader } from './reader.ts';
import { colors, readinessColors, rowColors } from './theme.ts';

export interface DetailActions {
  close: () => void;
  retry: () => void;
  /** A different file or the overview is showing. */
  changed: () => void;
  /** The same content scrolled. */
  moved: () => void;
  select: (tab: number) => void;
  page: (direction: 1 | -1) => void;
  drag: (pixels: number) => void;
}

interface View {
  context: CanvasRenderingContext2D;
  hovered: string | null;
  actions: DetailActions;
}

/** Canvas pixels. */
export const sidebar = 460;
export const top = 170;
export const bottom = 110;
const filesShown = 11;
const fileHeight = 78;

export function drawHeading(
  { context, hovered, actions }: View,
  pullRequest: PullRequest | null,
  failed = false,
): Region[] {
  const right = context.canvas.width - 220;
  const button = { size: 34, box: { x: right, y: 28, width: 190, height: 100 } };
  const close = { ...button, id: 'close', label: 'Close', press: actions.close };
  const regions = [drawButton(context, hovered, close)];
  if (failed) {
    const box = { ...button.box, x: right - 210 };
    const retry = { ...button, box, id: 'retry', label: 'Try again', press: actions.retry };
    regions.push(drawButton(context, hovered, retry));
  }
  if (!pullRequest) return regions;
  const state = readiness(pullRequest);
  const line = { x: 100, width: right - 130 };
  const { number, title, author, branch } = pullRequest;
  drawReadiness(context, state, { x: 56, y: 58, radius: 22 });
  drawText(context, safeLine(title), { ...line, y: 56, size: 44, weight: 700 });
  const facts = [readinessLabels[state], statusText(pullRequest), `#${number}`, author, branch];
  const color = readinessColors[state];
  drawText(context, safeLine(facts.join(' · ')), { ...line, y: 116, size: 28, color });
  return regions;
}

/** Shows a window of files around the selected one, so long lists stay reachable. */
export function drawFiles(
  { context, hovered, actions }: View,
  detail: PullRequestDetail,
  tab: number,
) {
  const names = ['Overview', ...detail.files.map((file) => `${file.path}`)];
  const first = Math.max(0, Math.min(tab - Math.floor(filesShown / 2), names.length - filesShown));
  const regions = names.slice(first, first + filesShown).map((name, index): Region => {
    const target = first + index;
    const id = `tab-${target}`;
    const box = { x: 20, y: top + index * fileHeight, width: sidebar - 40, height: fileHeight - 6 };
    const selected = target === tab;
    const fill = id === hovered ? colors.hover : colors.raised;
    drawBox(context, box, fill, selected ? colors.focus : undefined);
    drawFileName(context, detail, { name: safeLine(name), target, ...box });
    return { id, ...box, press: () => actions.select(target) };
  });
  const y = top + filesShown * fileHeight + 20;
  const count = `${detail.files.length} files · ${Math.max(tab, 0)} selected`;
  if (names.length > filesShown) {
    drawText(context, count, { x: 34, y, width: sidebar - 60, size: 24, color: colors.quiet });
  }
  return regions;
}

function drawFileName(
  context: CanvasRenderingContext2D,
  detail: PullRequestDetail,
  {
    name,
    target,
    x,
    y,
    width,
  }: { name: string; target: number; x: number; y: number; width: number },
): void {
  const file = detail.files[target - 1];
  const line = { x: x + 18, width: width - 36 };
  const short = name.split('/').at(-1) ?? name;
  drawText(context, short, { ...line, y: y + (file ? 24 : 36), size: 27, weight: 600 });
  if (!file) return;
  const facts = `${file.change} · +${file.additions} −${file.deletions}`;
  drawText(context, facts, { ...line, y: y + 53, size: 22, color: colors.quiet });
}

/** Draws only the visible rows, so a long diff costs the same as a short one. */
export function drawRows(
  { context, actions }: View,
  reader: Reader,
  { rowHeight, font }: { rowHeight: number; font: string },
): Region[] {
  const { width, height } = context.canvas;
  const box = { x: sidebar, y: top, width: width - sidebar - 20, height: height - top - bottom };
  drawBox(context, { ...box, x: box.x - 6, y: box.y - 6, height: box.height + 12 }, colors.space);
  context.font = font;
  context.textBaseline = 'middle';
  const letter = context.measureText('0').width;
  const shown = reader.rows.slice(reader.top, reader.top + Math.floor(box.height / rowHeight));
  shown.forEach((row, index) => {
    const { ink, paper, mark } = rowColors[row.kind];
    const y = box.y + (index + 0.5) * rowHeight;
    if (paper) {
      context.fillStyle = paper;
      context.fillRect(box.x + 4, y - rowHeight / 2, box.width - 14, rowHeight);
    }
    const number = row.continued ? undefined : (row.after ?? row.before);
    context.fillStyle = colors.quiet;
    context.textAlign = 'right';
    if (number !== undefined) context.fillText(String(number), box.x + letter * 5, y);
    context.fillStyle = ink;
    context.textAlign = 'left';
    if (!row.continued) context.fillText(mark, box.x + letter * 5.6, y);
    context.fillText(row.text, box.x + letter * 7, y);
  });
  return [{ id: 'rows', ...box, drag: actions.drag }];
}

export function drawControls({ context, hovered, actions }: View, position: string): Region[] {
  const { width, height } = context.canvas;
  const y = height - bottom + 14;
  const line = { x: sidebar + 10, y: y + 40, width: 700, size: 28, color: colors.quiet };
  drawText(context, position, line);
  const button = { size: 32, box: { x: width - 520, y, width: 240, height: 82 } };
  const up = { ...button, id: 'up', label: 'Page up', press: () => actions.page(-1) };
  const box = { ...button.box, x: width - 270 };
  const down = { ...button, box, id: 'down', label: 'Page down', press: () => actions.page(1) };
  return [drawButton(context, hovered, up), drawButton(context, hovered, down)];
}
