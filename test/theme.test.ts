import { expect, it } from 'vitest';
import {
  colors,
  healthColors,
  readinessColors,
  rowColors,
  shippingColors,
  sky,
} from '../src/client/panels/theme.ts';

function brightness(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, two: string): number {
  const [low = 0, high = 0] = [brightness(one), brightness(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

it('keeps every text color readable on every background it is drawn on', () => {
  // Stars are too small to sit behind a letter.
  const behind = [sky.sun, sky.sunLow, sky.hills, sky.farHills];
  const pairs = [
    ...[
      colors.text,
      colors.quiet,
      colors.line,
      ...Object.values(readinessColors),
      ...Object.values(healthColors),
      ...Object.values(shippingColors),
    ].flatMap((ink) =>
      [colors.space, colors.panel, colors.raised, colors.hover, ...behind].map(
        (paper) => [ink, paper] as const,
      ),
    ),
    ...Object.values(rowColors).flatMap(({ ink, paper }) => [
      [ink, paper ?? colors.space] as const,
      [colors.quiet, paper ?? colors.space] as const,
    ]),
  ];
  for (const [ink, paper] of pairs) {
    expect(contrast(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
  }
});
