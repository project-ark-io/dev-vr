import { drawBox, drawButton, drawText } from '../panels/draw.ts';
import { Panel } from '../panels/panel.ts';
import { colors } from '../panels/theme.ts';

/** Where another device approves this one. */
export const approveAddress = () => `${location.host}/approve`;

export const askText = (number: string) =>
  `On your phone, open ${approveAddress()} and enter ${number}`;

/** The number to enter on a phone, large enough to read back while looking at it. */
export function createNumber(number: string, stop: () => void): Panel {
  const size = { width: 1.1, height: 0.52, pixelsPerMetre: 1100 };
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    drawBox(context, { x: 0, y: 0, width, height }, colors.panel);
    const line = { x: width / 2, width: width - 60, align: 'center' as const };
    drawText(context, 'On your phone, open', { ...line, y: 60, size: 38, color: colors.quiet });
    drawText(context, approveAddress(), { ...line, y: 120, size: 48 });
    const spaced = [...number].join(' ');
    drawText(context, spaced, { ...line, y: 270, size: 170, color: colors.line });
    const box = { x: width / 2 - 150, y: height - 150, width: 300, height: 100 };
    return [
      drawButton(context, hovered, { id: 'stop', label: 'Stop', box, size: 36, press: stop }),
    ];
  }).redraw();
}
