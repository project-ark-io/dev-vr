import type { BufferGeometry } from 'three';
import { worstCareFirst, type Care } from '../data/care.ts';
import { plantColors } from '../panels/theme.ts';
import { plants, type PartKind } from './plant-kinds.ts';
import { partFor, root } from './plant-parts.ts';
import { point, Sculpt } from './sculpt.ts';

export type PlantKind = PartKind | 'system';

/** A system has one branch for each service and one root for each repo. Others have one of each. */
export interface Condition {
  above: Care[];
  below: Care[];
}

/** More than this can't be told apart. The worst are kept, so trouble never goes missing. */
export const mostParts = 10;

/** Builds every plant so it fits in the same small space, about 26 cm across. */
export function growPlant(kind: PlantKind, condition: Condition): BufferGeometry {
  const sculpt = new Sculpt();
  if (kind === 'system') return wholePlant(sculpt, condition);
  plants[kind](partFor(sculpt, condition.above[0] ?? 'dormant'));
  return sculpt.build();
}

function wholePlant(sculpt: Sculpt, { above, below }: Condition): BufferGeometry {
  const [tops, ends] = [above, below].map((all) => worstCareFirst(all).slice(0, mostParts));
  const ground = plantColors.thriving;
  sculpt.blob(point(0, -0.012), 0.066, ground.soil, { stretch: point(1.15, 0.36, 1) });
  sculpt.limb([point(0, -0.02), point(0.004, 0.03), point(0, 0.065)], 0.014, 0.009, ground.bark);
  spread(ends ?? []).forEach((care, index, { length }) => {
    const across = length === 1 ? 0 : (index / (length - 1)) * 2 - 1;
    const depth = index % 2 ? 0.028 : -0.022;
    const down = -0.1 + Math.abs(across) * 0.045;
    root(
      partFor(sculpt, care),
      [across * 0.045, -0.022, depth * 0.6],
      [across * 0.068, down, depth],
    );
  });
  spread(tops ?? []).forEach((care, index, { length }) => {
    const { look, droop } = partFor(sculpt, care);
    const across = length === 1 ? 0 : (index / (length - 1)) * 2 - 1;
    const depth = index % 2 ? 0.035 : -0.03;
    const high = (0.125 - across ** 2 * 0.045 - (index % 2) * 0.022) * (1 - droop * 0.5);
    const tip = point(across * (0.1 + droop * 0.012), high, depth);
    const rise = point(across * 0.06, 0.075 + (1 - Math.abs(across)) * 0.02, depth * 0.6);
    sculpt.limb([point(0, 0.05), rise, tip], 0.0065, 0.003, look.stem);
    if (care === 'rotting') {
      // Bare, with one dead leaf hanging on.
      sculpt.leaf([tip, tip.clone().add(point(across * 0.01, -0.04))], 0.02, look.leaf);
      return void sculpt.blob(tip, 0.009, look.spot);
    }
    const size = (length > 6 ? 0.032 : 0.04) * (1 - droop * 0.35);
    sculpt.blob(tip, size, look.leaf, { stretch: point(1.05, 0.9, 1), rough: 0.3 });
    if (care === 'wilting') {
      for (const way of [-1, 1]) {
        const from = tip.clone().add(point(way * size * 0.5, -size * 0.4));
        sculpt.leaf([from, from.clone().add(point(way * 0.012, -0.034))], 0.018, look.leaf);
      }
    }
  });
  return sculpt.build();
}

/** The worst go in the middle, facing the viewer, with better ones on either side. */
const spread = (worstFirst: Care[]): Care[] =>
  worstFirst.reduce<Care[]>(
    (row, care, index) => (index % 2 ? [...row, care] : [care, ...row]),
    [],
  );
