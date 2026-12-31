import type { Screen, TerminalKey } from '../../model/schema.ts';
import { drawBox, drawButton, drawText } from '../panels/draw.ts';
import { Panel, type Region } from '../panels/panel.ts';
import { colors, mono } from '../panels/theme.ts';
import { safeLine } from '../text/safe.ts';
import type { Draft, TerminalStore } from './store.ts';
import { stopKeys } from './strokes.ts';

const size = { width: 1.6, height: 1.24, pixelsPerMetre: 1100 };
const edge = 24;
const header = 84;
const rowHeight = 92;
const footer = rowHeight * 2 + edge * 2;

export const keyLabels: Record<TerminalKey, string> = {
  enter: 'Enter',
  escape: 'Esc',
  tab: 'Tab',
  up: '↑ Up',
  down: '↓ Down',
  left: '← Left',
  right: '→ Right',
  backspace: 'Delete',
  interrupt: 'Ctrl+C',
};

export interface TerminalActions {
  close: () => void;
  /** Opens the keyboard. */
  type: () => void;
  send: (thenEnter: boolean) => void;
}

export const liveText = (name: string) =>
  `Live: every key goes to ${safeLine(name)}. ${stopKeys} stops`;

export const describeDraft = (draft: NonNullable<Draft>): string =>
  'text' in draft ? safeLine(draft.text) : keyLabels[draft.key];

/**
 * One terminal. Choosing a key or typing only prepares it: a second press, on a different part of
 * the panel, sends it. So a stray pinch can never answer an agent.
 */
export function createTerminalPanel(store: TerminalStore, actions: TerminalActions): Panel {
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    const { live } = store;
    drawBox(
      context,
      { x: 0, y: 0, width, height },
      colors.panel,
      live.id ? colors.focus : undefined,
    );
    const { watched, screen } = store;
    const facts = [watched?.repo, watched?.branch, watched?.program].filter((fact) => fact);
    const title = safeLine([watched?.name ?? 'Terminal', ...facts].join(' · '));
    drawText(context, title, { x: edge, y: header / 2, width: width - 260, size: 36 });
    const regions = [
      drawButton(context, hovered, {
        id: 'close',
        label: 'Close',
        size: 32,
        box: { x: width - 200, y: 12, width: 180, height: header - 20 },
        press: actions.close,
      }),
    ];
    const area = { y: header, height: height - header - footer };
    if (screen.status === 'ready') drawScreen(context, screen.value, area);
    else {
      const text = screen.status === 'loading' ? 'Loading…' : 'This terminal has closed or is away';
      const y = area.y + area.height / 2;
      drawText(context, text, { x: width / 2, y, width: width - 80, size: 40, align: 'center' });
    }
    const top = height - footer + edge / 2;
    if (live.id) return [...regions, drawLive(context, hovered, { store, top })];
    return [
      ...regions,
      ...drawDraft(context, hovered, { store, actions, top }),
      ...drawKeys(context, hovered, { store, top: top + rowHeight + edge / 2 }),
    ];
  }).redraw();
}

function drawScreen(
  context: CanvasRenderingContext2D,
  { columns, rows, lines, cursor }: Screen,
  area: { y: number; height: number },
): void {
  const width = context.canvas.width - edge * 2;
  const tall = Math.min(area.height / rows, (width / columns) * 2.05);
  context.font = `${tall * 0.8}px ${mono}`;
  const wide = Math.min(context.measureText('M').width, width / columns);
  context.textBaseline = 'middle';
  context.textAlign = 'left';
  lines.forEach((line, row) => {
    let column = 0;
    const y = area.y + row * tall;
    for (const { text, ink, paper } of line) {
      const letters = [...text];
      const x = edge + column * wide;
      if (paper) {
        context.fillStyle = paper;
        context.fillRect(x, y, letters.length * wide, tall);
      }
      context.fillStyle = ink ?? colors.text;
      // Squeezed to its columns, so everything after it stays lined up.
      if (text.trim()) context.fillText(text, x, y + tall / 2, letters.length * wide);
      column += letters.length;
    }
  });
  if (!cursor) return;
  context.strokeStyle = colors.line;
  context.lineWidth = 3;
  context.strokeRect(edge + cursor.column * wide, area.y + cursor.row * tall, wide, tall);
}

/** Nothing else can be pressed meanwhile, so a pinch can only stop it. */
function drawLive(
  context: CanvasRenderingContext2D,
  hovered: string | null,
  { store, top }: { store: TerminalStore; top: number },
): Region {
  const { width } = context.canvas;
  drawText(context, liveText(store.watched?.name ?? 'this terminal'), {
    x: edge,
    y: top + rowHeight / 2,
    width: width - edge * 3 - 320,
    size: 32,
  });
  return drawButton(context, hovered, {
    id: 'live',
    label: 'Stop typing',
    size: 32,
    box: { x: width - edge - 320, y: top, width: 320, height: rowHeight },
    press: () => store.live.stop(),
  });
}

function drawDraft(
  context: CanvasRenderingContext2D,
  hovered: string | null,
  { store, actions, top }: { store: TerminalStore; actions: TerminalActions; top: number },
): Region[] {
  const { draft, problem } = store;
  const { width } = context.canvas;
  const field = { x: edge, y: top, width: width * 0.5, height: rowHeight };
  drawBox(context, field, hovered === 'type' ? colors.hover : colors.raised);
  const what = draft && ('text' in draft ? 'Type' : 'Press');
  const ready = draft ? `${what}: ${describeDraft(draft)}` : 'Choose here to type';
  drawText(context, problem ? `${problem} · ${ready}` : ready, {
    x: field.x + 20,
    y: top + rowHeight / 2,
    width: field.width - 40,
    size: 32,
    color: draft ? colors.text : colors.quiet,
  });
  const regions: Region[] = [{ id: 'type', ...field, press: actions.type }];
  if (!draft) {
    const live = drawButton(context, hovered, {
      id: 'live',
      label: 'Live keyboard',
      size: 32,
      box: { x: width - edge - 320, y: top, width: 320, height: rowHeight },
      press: () => store.startLive(),
    });
    return [...regions, live];
  }
  const buttons = [
    { id: 'send', label: 'Send', press: () => actions.send(false) },
    ...('text' in draft
      ? [{ id: 'send-enter', label: 'Send + Enter', press: () => actions.send(true) }]
      : []),
    { id: 'clear', label: 'Clear', press: () => store.prepare(null) },
  ];
  const start = field.x + field.width + 16;
  const each = (width - edge - start) / buttons.length;
  return [
    ...regions,
    ...buttons.map((button, index) =>
      drawButton(context, hovered, {
        ...button,
        size: 32,
        box: { x: start + index * each, y: top, width: each - 8, height: rowHeight },
      }),
    ),
  ];
}

const offered: TerminalKey[] = [
  ...(['enter', 'escape', 'tab', 'up', 'down', 'left', 'right', 'backspace', 'interrupt'] as const),
];

function drawKeys(
  context: CanvasRenderingContext2D,
  hovered: string | null,
  { store, top }: { store: TerminalStore; top: number },
): Region[] {
  const each = (context.canvas.width - edge * 2) / offered.length;
  return offered.map((key, index) =>
    drawButton(context, hovered, {
      id: `key-${key}`,
      label: keyLabels[key],
      size: 30,
      box: { x: edge + index * each, y: top, width: each - 8, height: rowHeight },
      press: () => store.prepare({ key }),
    }),
  );
}
