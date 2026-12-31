import type { Care } from '../data/care.ts';
import { plantColors } from '../panels/theme.ts';
import { point, type Sculpt } from './sculpt.ts';

type Look = (typeof plantColors)[Care];
export interface Part {
  sculpt: Sculpt;
  look: Look;
  care: Care;
  /** From 0, upright, to 1, collapsed. */
  droop: number;
}

/** How far each condition hangs. */
const droops: Record<Care, number> = { thriving: 0, dormant: 0.15, wilting: 0.6, rotting: 1 };
export const partFor = (sculpt: Sculpt, care: Care): Part => ({
  sculpt,
  care,
  look: plantColors[care],
  droop: droops[care],
});

/** Dark soft patches. Rot shows in shape and spots too, not only in color. */
export function spots(
  { sculpt, look, care }: Part,
  places: [number, number, number, number][],
): void {
  if (care !== 'rotting') return;
  for (const [x, y, z, size] of places) sculpt.blob(point(x, y, z), size, look.spot);
}

/** One root that forks on the way down. Rotten ones are short, limp and dark. */
export function root(
  part: Part,
  from: [number, number, number],
  reach: [number, number, number],
): void {
  const { sculpt, look, care } = part;
  const [x, y, z] = from;
  const short = care === 'rotting' ? 0.62 : care === 'wilting' ? 0.85 : 1;
  const [dx, dy, dz] = reach.map((length) => length * short) as [number, number, number];
  const thick = care === 'rotting' ? 0.0085 : 0.0075;
  const middle = point(x + dx * 0.55, y + dy * 0.35, z + dz * 0.5);
  const end = point(x + dx, y + dy, z + dz);
  sculpt.limb([point(x, y, z), middle, end], thick, care === 'rotting' ? 0.005 : 0.0015, look.root);
  if (care === 'rotting') {
    sculpt.blob(end, 0.009, look.spot);
    return;
  }
  for (const [along, way] of [
    [0.45, 1],
    [0.72, -1],
  ] as const) {
    const start = point(x + dx * along, y + dy * (along * 0.85), z + dz * along);
    const tip = start.clone().add(point(way * 0.022 + dx * 0.15, dy * 0.28, way * 0.012));
    sculpt.limb(
      [
        start,
        start
          .clone()
          .lerp(tip, 0.5)
          .add(point(way * 0.004, 0)),
        tip,
      ],
      0.003,
      0.001,
      look.root,
    );
  }
}

/** The top of a stem that leans over as it droops. */
export function lean(droop: number, height: number, foot = -0.1) {
  const top = point(droop * 0.075, foot + height * (1 - droop * 0.42), 0.01);
  const bend = point(droop * 0.012, foot + height * (0.62 - droop * 0.02), 0);
  return { foot: point(0, foot), bend, top };
}
