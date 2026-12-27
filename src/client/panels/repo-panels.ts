import type { PullRequestsReply } from '../../model/api.ts';
import { readiness } from '../data/readiness.ts';
import type { Load } from '../data/store.ts';
import { safeLine } from '../text/safe.ts';
import { drawBox, drawButton, drawText } from './draw.ts';
import { Panel } from './panel.ts';
import { colors } from './theme.ts';

const headerSize = { width: 0.56, height: 0.15, pixelsPerMetre: 1100 };
const footerSize = { width: 0.4, height: 0.09, pixelsPerMetre: 1100 };

export function repoSummary(load: Load<PullRequestsReply>): string {
  if (load.status === 'loading') return 'Loading pull requests…';
  if (load.status === 'failed') return "Couldn't load this repo";
  const { pullRequests, truncated } = load.value;
  if (pullRequests.length === 0) return 'No open pull requests';
  const ready = pullRequests.filter((item) => readiness(item) === 'ready').length;
  return `${pullRequests.length}${truncated ? '+' : ''} open · ${ready} ready`;
}

export function createRepoHeader(
  name: string,
  load: Load<PullRequestsReply>,
  retry: () => void,
): Panel {
  return new Panel(headerSize, (context, hovered) => {
    const { width, height } = context.canvas;
    const failed = load.status === 'failed';
    drawBox(context, { x: 0, y: 0, width, height }, colors.panel);
    const line = { x: 28, width: width - (failed ? 220 : 56) };
    drawText(context, safeLine(name), { ...line, y: height * 0.32, size: 38, weight: 700 });
    const summary = { ...line, y: height * 0.7, size: 28, color: colors.quiet };
    drawText(context, repoSummary(load), summary);
    if (!failed) return [];
    const box = { x: width - 190, y: 20, width: 170, height: height - 40 };
    return [
      drawButton(context, hovered, {
        id: 'retry',
        label: 'Try again',
        box,
        size: 28,
        press: retry,
      }),
    ];
  }).redraw();
}

export function createPageButton(page: number, pages: number, next: () => void): Panel {
  return new Panel(footerSize, (context, hovered) => {
    const { width, height } = context.canvas;
    const label = `Page ${page + 1} of ${pages} · Next`;
    const box = { x: 0, y: 0, width, height };
    return [drawButton(context, hovered, { id: 'page', label, box, size: 30, press: next })];
  }).redraw();
}
