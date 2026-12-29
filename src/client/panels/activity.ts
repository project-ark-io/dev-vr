import type { Service } from '../../model/schema.ts';
import { activityText, busiestHour } from '../data/activity.ts';
import { drawText } from './draw.ts';
import { colors } from './theme.ts';

const barsHeight = 110;

/** The last day as one bar per hour, with its total and its busiest hour in words. */
export function drawActivity(
  context: CanvasRenderingContext2D,
  { activity }: Service,
  top: number,
): void {
  const left = 40;
  const width = context.canvas.width - left * 2;
  const line = { x: left, y: top, width: width / 2 - 20 };
  if (!activity) {
    drawText(context, 'Traffic not measured', { ...line, size: 30, color: colors.quiet });
    return;
  }
  const busiest = busiestHour(activity);
  drawText(context, activityText(activity), { ...line, size: 34 });
  const right = { ...line, x: left + width, align: 'right' as const, size: 28 };
  if (busiest.count) drawText(context, busiest.text, { ...right, color: colors.quiet });
  const base = top + 40 + barsHeight;
  const slot = width / activity.hours.length;
  context.fillStyle = colors.line;
  activity.hours.forEach((count, index) => {
    if (count === 0) return;
    const height = Math.max(4, (count / busiest.count) * barsHeight);
    context.beginPath();
    context.roundRect(left + index * slot + 6, base - height, slot - 12, height, [4, 4, 0, 0]);
    context.fill();
  });
  context.fillStyle = colors.dim;
  context.fillRect(left, base, width, 3);
  const under = { y: base + 26, width: 300, size: 24, color: colors.quiet };
  drawText(context, '24 hours ago', { ...under, x: left });
  drawText(context, 'Now', { ...under, x: left + width, align: 'right' });
}
