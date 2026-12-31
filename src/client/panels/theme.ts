import type { RowKind } from '../text/rows.ts';
import type { Care } from '../data/care.ts';
import type { Readiness } from '../data/readiness.ts';
import type { Shipping } from '../data/shipping.ts';
import type { Health } from '../data/systems.ts';

/** A terminal font for labels. It is small for its size, so draw.ts enlarges it. */
export const terminal = 'VT323, ui-monospace, Menlo, monospace';
/** Code keeps a plain font, because reading a diff matters more than the look. */
export const mono = 'ui-monospace, Menlo, "Roboto Mono", "Droid Sans Mono", monospace';

/** A garden at dusk. Text colors keep at least 4.5:1 contrast; test/theme.test.ts checks. */
export const colors = {
  space: '#07120f',
  panel: '#0d1c16',
  raised: '#173026',
  hover: '#244936',
  focus: '#ffffff',
  text: '#f6f3dd',
  quiet: '#b3cba4',
  /** Outlines, wires and shapes: lamplight. */
  line: '#ffc65c',
  /** Roots that carry calls, and the water moving along them. */
  dim: '#8d7a56',
  water: '#7fd0f0',
};

/** Large parts of the background. Labels sit in front of all of these. */
export const garden = {
  top: '#060d1c',
  high: '#0b1a30',
  middle: '#12303f',
  low: '#1d4448',
  glow: '#663225',
  plum: '#3d2447',
  farHills: '#24474a',
  hills: '#1a3b38',
  mist: '#284744',
  trees: '#0c211b',
  leaves: '#16372a',
  trunk: '#1b1a14',
  glass: '#4d3a1a',
  lamp: '#5c3a11',
  frame: '#122019',
  grass: '#1b3f24',
  farGrass: '#1d3b33',
  stone: '#3e433d',
  stoneEdge: '#30372f',
  fence: '#3c433e',
  soil: '#241a13',
  wood: '#463321',
  sprout: '#234a29',
};

/** Bright, but too small to sit behind a letter, or kept clear of the labels. */
export const lights = {
  moon: '#f3ecd2',
  moonSpots: '#d9cfae',
  moonlight: '#1c3038',
  stars: '#a9bcc4',
  firefly: '#e6ff8a',
  flowers: ['#c9577f', '#d98a3d', '#8f6fc4', '#d9c9a3', '#c2473f', '#d6b340', '#5f86cf'],
};

const healthyPlant = {
  leaf: '#5fb85a',
  stem: '#7a9a4c',
  bark: '#8a6440',
  root: '#e3cd9f',
  soil: '#6d4a30',
  soilLight: '#8c6340',
  stone: '#a3a596',
  petal: '#f08fb4',
  center: '#ffd45e',
  bulb: '#c98a52',
  bulbLight: '#e0a96c',
  water: '#4fb4e6',
  waterLight: '#a2e0fa',
  spot: '#5b4a2e',
  can: '#4f8f8a',
  canLight: '#78b8ae',
};

/** Fresh, asleep, thirsty and rotten. Shape says the same: see plants.ts. */
export const plantColors: Record<Care, typeof healthyPlant> = {
  thriving: healthyPlant,
  dormant: {
    ...healthyPlant,
    leaf: '#8a9c92',
    stem: '#87928a',
    bark: '#857d74',
    root: '#a9a69b',
    petal: '#b5aeb8',
    bulb: '#9c948a',
    bulbLight: '#b3aca2',
    water: '#8fa5ae',
    waterLight: '#b4c3c9',
  },
  wilting: {
    ...healthyPlant,
    leaf: '#d1ae3c',
    stem: '#a8954a',
    root: '#b98a55',
    soil: '#8a6d4d',
    soilLight: '#a88a63',
    petal: '#cf9a72',
    center: '#a8813c',
    bulb: '#a9743d',
    bulbLight: '#bd8c4c',
    water: '#9aa850',
    waterLight: '#bcc476',
  },
  rotting: {
    ...healthyPlant,
    leaf: '#8f5a34',
    stem: '#74563a',
    root: '#7a4a35',
    soil: '#4d3a2e',
    soilLight: '#5f4838',
    petal: '#8c5344',
    center: '#4d3422',
    bulb: '#7d5038',
    bulbLight: '#8d5f44',
    water: '#6e5f38',
    waterLight: '#857648',
    spot: '#a7b37c',
  },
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
  hunk: { ink: colors.quiet, paper: colors.raised, mark: '' },
};
