import { drawBox, drawButton, drawText, type Button } from './draw.ts';
import { Panel } from './panel.ts';
import { colors } from './theme.ts';

export interface ToolbarActions {
  map: () => void;
  terminals: () => void;
  tend: () => void;
  /** How many things need tending. */
  tasks: () => number;
  smaller: () => void;
  larger: () => void;
  reload: () => void;
}

export function createToolbar(actions: ToolbarActions): Panel {
  const size = { width: 1.2, height: 0.1, pixelsPerMetre: 1100 };
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    const count = actions.tasks();
    const buttons: Pick<Button, 'id' | 'label' | 'press'>[] = [
      { id: 'map', label: 'Map', press: actions.map },
      { id: 'tend', label: count ? `Tend (${count})` : 'Tend', press: actions.tend },
      { id: 'terminals', label: 'Terminals', press: actions.terminals },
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

/** A heading over the space. Reads its text each time it is drawn. */
export function createTitle(text: () => { name: string; facts: string }): Panel {
  return new Panel({ width: 1.1, height: 0.17, pixelsPerMetre: 1100 }, (context) => {
    const { width, height } = context.canvas;
    const { name, facts } = text();
    const line = { x: width / 2, width: width - 40, align: 'center' as const };
    drawText(context, name, { ...line, y: height * 0.32, size: 62, color: colors.line });
    drawText(context, facts, { ...line, y: height * 0.78, size: 30, color: colors.quiet });
    return [];
  }).redraw();
}

export function createMessage(
  text: string,
  retry: (() => void) | null,
  label = 'Try again',
): Panel {
  const size = { width: 1.1, height: 0.26, pixelsPerMetre: 1100 };
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    const box = { x: width / 2 - 150, y: height * 0.55, width: 300, height: 100 };
    drawMessage(context, text, retry ? height * 0.3 : height / 2);
    if (!retry) return [];
    return [
      drawButton(context, hovered, {
        id: 'retry',
        label,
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
