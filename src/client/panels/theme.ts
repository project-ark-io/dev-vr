import type { RowKind } from '../text/rows.ts';
import type { Readiness } from '../data/readiness.ts';

export const sans = 'system-ui, -apple-system, Roboto, sans-serif';
export const mono = 'ui-monospace, Menlo, "Roboto Mono", "Droid Sans Mono", monospace';

/** Text colors keep at least 4.5:1 contrast on the panel colors; test/theme.test.ts checks. */
export const colors = {
  space: '#0b0f17',
  panel: '#161c28',
  raised: '#222b3b',
  hover: '#33415a',
  focus: '#ffffff',
  text: '#eef2f8',
  quiet: '#a9b4c6',
};

export const readinessColors: Record<Readiness, string> = {
  ready: '#5fd38d',
  waiting: '#7db7ff',
  'needs-work': '#ffb066',
};

export const rowColors: Record<RowKind, { ink: string; paper: string | null; mark: string }> = {
  text: { ink: colors.text, paper: null, mark: '' },
  heading: { ink: '#7db7ff', paper: null, mark: '' },
  same: { ink: colors.text, paper: null, mark: ' ' },
  added: { ink: '#d6ffe4', paper: '#143524', mark: '+' },
  removed: { ink: '#ffdcd8', paper: '#451f22', mark: '-' },
  hunk: { ink: colors.quiet, paper: '#1d2533', mark: '' },
};
