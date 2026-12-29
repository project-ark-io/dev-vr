import type { RowKind } from '../text/rows.ts';
import type { Readiness } from '../data/readiness.ts';
import type { Shipping } from '../data/shipping.ts';
import type { Health } from '../data/systems.ts';

/** A terminal font for labels. It is small for its size, so draw.ts enlarges it. */
export const terminal = 'VT323, ui-monospace, Menlo, monospace';
/** Code keeps a plain font, because reading a diff matters more than the look. */
export const mono = 'ui-monospace, Menlo, "Roboto Mono", "Droid Sans Mono", monospace';

/** An amber terminal. Text colors keep at least 4.5:1 contrast; test/theme.test.ts checks. */
export const colors = {
  space: '#0c0906',
  panel: '#17110a',
  raised: '#281c0e',
  hover: '#44300f',
  focus: '#ffffff',
  text: '#ffeccb',
  quiet: '#cfa972',
  /** Outlines, wires and shapes. */
  line: '#ffa630',
  dim: '#7a4d16',
};

/** Far behind everything, and dark enough for text to stay readable in front of it. */
export const sky = {
  sun: '#54300b',
  sunLow: '#301706',
  hills: '#573710',
  farHills: '#38240c',
  stars: '#b8935c',
};

export const readinessColors: Record<Readiness, string> = {
  ready: '#5dff9b',
  waiting: '#6fd6ff',
  'needs-work': '#ff8f7a',
};

/** Commits waiting to ship, everything shipped, or not known. */
export const shippingColors: Record<Shipping, string> = {
  waiting: '#6fd6ff',
  current: '#5dff9b',
  unknown: colors.quiet,
};

export const healthColors: Record<Health, string> = {
  healthy: '#5dff9b',
  degraded: '#ffe45c',
  down: '#ff8f7a',
  unknown: colors.quiet,
};

export const rowColors: Record<RowKind, { ink: string; paper: string | null; mark: string }> = {
  text: { ink: colors.text, paper: null, mark: '' },
  heading: { ink: '#6fd6ff', paper: null, mark: '' },
  same: { ink: colors.text, paper: null, mark: ' ' },
  added: { ink: '#d6ffe4', paper: '#143524', mark: '+' },
  removed: { ink: '#ffdcd8', paper: '#451f22', mark: '-' },
  hunk: { ink: colors.quiet, paper: '#281c0e', mark: '' },
};
