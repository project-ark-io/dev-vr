import type { Readiness } from '../data/readiness.ts';
import { shorten } from '../text/wrap.ts';
import type { Region } from './panel.ts';
import { colors, readinessColors, sans } from './theme.ts';

type Context = CanvasRenderingContext2D;
export type Box = Pick<Region, 'x' | 'y' | 'width' | 'height'>;

export function drawBox(context: Context, box: Box, fill: string, outline?: string): void {
  context.beginPath();
  context.roundRect(box.x + 3, box.y + 3, box.width - 6, box.height - 6, 14);
  context.fillStyle = fill;
  context.fill();
  if (!outline) return;
  context.lineWidth = 6;
  context.strokeStyle = outline;
  context.stroke();
}

export interface TextStyle {
  x: number;
  y: number;
  width: number;
  size: number;
  color?: string;
  weight?: number;
  align?: CanvasTextAlign;
}

/** Draws one line, centered on `y` and shortened to fit. */
export function drawText(context: Context, text: string, style: TextStyle): void {
  const { x, y, width, size, color = colors.text, weight = 400, align = 'left' } = style;
  context.font = `${weight} ${size}px ${sans}`;
  context.fillStyle = color;
  context.textAlign = align;
  context.textBaseline = 'middle';
  context.fillText(
    shorten(text, width, (part) => context.measureText(part).width),
    x,
    y,
  );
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
    weight: 600,
  });
  return { id, ...box, press };
}
