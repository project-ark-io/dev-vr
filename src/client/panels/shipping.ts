import type { Deploy } from '../../model/schema.ts';
import { deployText, shippingOf } from '../data/shipping.ts';
import { drawBox, drawText } from './draw.ts';
import { Panel } from './panel.ts';
import { colors, shippingColors } from './theme.ts';

export interface ShippingRow {
  deploy: Deploy;
  name: string;
  press: () => void;
}

const rowHeight = 130;
const shown = 6;

/** Where a repo ships: one row for each service, which opens it. */
export function createShipping(rows: ShippingRow[], empty: string, textScale: number): Panel {
  const visible = rows.slice(0, shown);
  const height = (110 + Math.max(1, visible.length) * rowHeight) / 1100;
  return new Panel({ width: 0.78, height, pixelsPerMetre: 1100 }, (context, hovered) => {
    const { canvas } = context;
    const { width } = canvas;
    drawBox(context, { x: 0, y: 0, width, height: canvas.height }, colors.panel);
    const more = rows.length > shown ? ` (${shown} of ${rows.length})` : '';
    const line = { x: 28, width: width - 56 };
    drawText(context, `Ships to${more}`, { ...line, y: 50, size: 36, color: colors.line });
    if (rows.length === 0) drawText(context, empty, { ...line, y: 150, size: 32 });
    return visible.map(({ deploy, name, press }, index) => {
      const id = deploy.serviceId;
      const box = { x: 14, y: 94 + index * rowHeight, width: width - 28, height: rowHeight - 12 };
      drawBox(context, box, id === hovered ? colors.hover : colors.raised);
      const color = shippingColors[shippingOf(deploy)];
      drawText(context, name, { ...line, x: 36, y: box.y + 38, size: 34 * textScale });
      const facts = { ...line, x: 36, y: box.y + 84, size: 23 * textScale, color };
      drawText(context, deployText(deploy), { ...facts, width: width - 72 });
      return { id, ...box, press };
    });
  }).redraw();
}
