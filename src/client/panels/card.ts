import type { PullRequest } from '../../model/schema.ts';
import { readiness, readinessLabels, statusText } from '../data/readiness.ts';
import { safeLine } from '../text/safe.ts';
import { drawBox, drawReadiness, drawText } from './draw.ts';
import { Panel } from './panel.ts';
import { colors, readinessColors } from './theme.ts';

const size = { width: 0.56, height: 0.15, pixelsPerMetre: 1100 };

export interface CardActions {
  isFocused: () => boolean;
  textScale: () => number;
  press: () => void;
}

export function createCard(pullRequest: PullRequest, actions: CardActions): Panel {
  const state = readiness(pullRequest);
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    const box = { x: 0, y: 0, width, height };
    const scale = actions.textScale();
    const outline = actions.isFocused() ? colors.focus : undefined;
    drawBox(context, box, hovered ? colors.hover : colors.panel, outline);
    drawReadiness(context, state, { x: 42, y: height / 2, radius: 20 });
    const line = { x: 80, width: width - 100 };
    const title = safeLine(pullRequest.title);
    drawText(context, title, { ...line, y: height * 0.24, size: 32 * scale, weight: 600 });
    drawText(context, `${readinessLabels[state]} · ${statusText(pullRequest)}`, {
      ...line,
      y: height * 0.52,
      size: 24 * scale,
      color: readinessColors[state],
    });
    drawText(context, `#${pullRequest.number} by ${safeLine(pullRequest.author)}`, {
      ...line,
      y: height * 0.78,
      size: 24 * scale,
      color: colors.quiet,
    });
    return [{ id: 'card', ...box, press: actions.press }];
  }).redraw();
}
