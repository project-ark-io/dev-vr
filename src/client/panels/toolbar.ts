import { drawBox, drawButton, drawText, type Button } from './draw.ts';
import { Panel } from './panel.ts';
import { colors } from './theme.ts';

export interface ToolbarActions {
  smaller: () => void;
  larger: () => void;
  reload: () => void;
}

export function createToolbar(actions: ToolbarActions): Panel {
  const size = { width: 0.78, height: 0.1, pixelsPerMetre: 1100 };
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    const buttons: Pick<Button, 'id' | 'label' | 'press'>[] = [
      { id: 'smaller', label: 'Smaller text', press: actions.smaller },
      { id: 'larger', label: 'Larger text', press: actions.larger },
      { id: 'reload', label: 'Reload', press: actions.reload },
    ];
    const each = width / buttons.length;
    return buttons.map((button, index) =>
      drawButton(context, hovered, {
        ...button,
        size: 32,
        box: { x: index * each, y: 0, width: each, height },
      }),
    );
  }).redraw();
}

export function createMessage(text: string, retry: (() => void) | null): Panel {
  const size = { width: 1.1, height: 0.26, pixelsPerMetre: 1100 };
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    const box = { x: width / 2 - 150, y: height * 0.55, width: 300, height: 100 };
    drawMessage(context, text, retry ? height * 0.3 : height / 2);
    if (!retry) return [];
    return [
      drawButton(context, hovered, {
        id: 'retry',
        label: 'Try again',
        box,
        size: 36,
        press: retry,
      }),
    ];
  }).redraw();
}

function drawMessage(context: CanvasRenderingContext2D, text: string, y: number): void {
  const { width, height } = context.canvas;
  drawBox(context, { x: 0, y: 0, width, height }, colors.panel);
  drawText(context, text, { x: width / 2, y, width: width - 60, size: 42, align: 'center' });
}
