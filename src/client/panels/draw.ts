import type { Readiness } from '../data/readiness.ts';
import { shorten } from '../text/wrap.ts';
import type { Region } from './panel.ts';
import type { Health } from '../data/systems.ts';
import { colors, healthColors, readinessColors, terminal } from './theme.ts';

type Context = CanvasRenderingContext2D;
export type Box = Pick<Region, 'x' | 'y' | 'width' | 'height'>;

export function drawBox(context: Context, box: Box, fill: string, outline?: string): void {
  context.beginPath();
  context.rect(box.x + 3, box.y + 3, box.width - 6, box.height - 6);
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = outline ? 6 : 3;
  context.strokeStyle = outline ?? colors.dim;
  context.stroke();
}

/** Bright corners, like a targeting display. */
export function drawCorners(context: Context, box: Box, color: string = colors.line): void {
  const arm = Math.min(box.width, box.height) * 0.16;
  const [left, top, right, bottom] = [
    box.x + 4,
    box.y + 4,
    box.x + box.width - 4,
    box.y + box.height - 4,
  ];
  context.beginPath();
  for (const [x, y, dx, dy] of [
    [left, top, arm, arm],
    [right, top, -arm, arm],
    [right, bottom, -arm, -arm],
    [left, bottom, arm, -arm],
  ] as const) {
    context.moveTo(x + dx, y);
    context.lineTo(x, y);
    context.lineTo(x, y + dy);
  }
  context.lineWidth = 6;
  context.strokeStyle = color;
  context.stroke();
}

/** The terminal font looks about a quarter smaller than others at the same size. */
const enlarge = 1.3;

export interface TextStyle {
  x: number;
  y: number;
  width: number;
  size: number;
  color?: string;
  align?: CanvasTextAlign;
  /** A dark edge, for text with nothing behind it but the scene. */
  halo?: boolean;
}

const fontOf = (size: number) => `${Math.round(size * enlarge)}px ${terminal}`;

/** How wide a line is before it is shortened. */
export function textWidth(context: Context, text: string, size: number): number {
  context.font = fontOf(size);
  return context.measureText(text).width;
}

/** A see-through dark plate, dark enough to read text on whatever is behind it. */
export function drawPlate(context: Context, { x, y, width, height }: Box): void {
  context.beginPath();
  context.roundRect(x, y, width, height, 14);
  context.fillStyle = `${colors.space}c8`;
  context.fill();
}

/** Draws one line, centered on `y` and shortened to fit. */
export function drawText(context: Context, text: string, style: TextStyle): void {
  const { x, y, width, size, color = colors.text, align = 'left', halo = false } = style;
  context.font = fontOf(size);
  context.fillStyle = color;
  context.textAlign = align;
  context.textBaseline = 'middle';
  const line = shorten(text, width, (part) => context.measureText(part).width);
  if (halo) {
    context.lineWidth = 12;
    context.lineJoin = 'round';
    context.strokeStyle = colors.space;
    context.strokeText(line, x, y);
  }
  context.fillText(line, x, y);
}

/** A circle, a square or a triangle, so readiness never depends on color alone. */
export function drawReadiness(
  context: Context,
  state: Readiness,
  { x, y, radius }: { x: number; y: number; radius: number },
): void {
  context.beginPath();
  if (state === 'ready') context.arc(x, y, radius, 0, Math.PI * 2);
  if (state === 'waiting') {
    context.rect(x - radius * 0.85, y - radius * 0.85, radius * 1.7, radius * 1.7);
  }
  if (state === 'needs-work') {
    context.moveTo(x, y - radius);
    context.lineTo(x + radius, y + radius * 0.85);
    context.lineTo(x - radius, y + radius * 0.85);
    context.closePath();
  }
  context.fillStyle = readinessColors[state];
  context.fill();
}

/** A circle, a triangle, a cross or a ring, so health never depends on color alone. */
export function drawHealth(
  context: Context,
  health: Health,
  { x, y, radius }: { x: number; y: number; radius: number },
): void {
  const color = healthColors[health];
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = radius * 0.45;
  context.beginPath();
  if (health === 'degraded') {
    context.moveTo(x, y - radius);
    context.lineTo(x + radius, y + radius * 0.85);
    context.lineTo(x - radius, y + radius * 0.85);
  } else if (health === 'down') {
    context.moveTo(x - radius, y - radius);
    context.lineTo(x + radius, y + radius);
    context.moveTo(x + radius, y - radius);
    context.lineTo(x - radius, y + radius);
  } else {
    context.arc(x, y, radius * 0.9, 0, Math.PI * 2);
  }
  if (health === 'down' || health === 'unknown') context.stroke();
  else context.fill();
}

export interface Button {
  id: string;
  label: string;
  box: Box;
  size: number;
  press: () => void;
}

export function drawButton(context: Context, hovered: string | null, button: Button): Region {
  const { id, label, box, size, press } = button;
  drawBox(context, box, id === hovered ? colors.hover : colors.raised);
  drawText(context, label, {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    width: box.width - 24,
    size,
    align: 'center',
    color: colors.line,
  });
  return { id, ...box, press };
}
