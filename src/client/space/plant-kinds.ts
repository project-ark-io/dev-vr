import type { Service } from '../../model/schema.ts';
import { randomFrom } from './paint.ts';
import { lean, root, spots, type Part } from './plant-parts.ts';
import { point } from './sculpt.ts';

export type PartKind = Service['kind'] | 'repo' | 'terminal';

/** What each thing does decides which part of the garden it is. */
export const plants: Record<PartKind, (part: Part) => void> = {
  repo: roots,
  compute: stem,
  function: singleLeaf,
  database: bulb,
  queue: drops,
  storage: soil,
  website: flower,
  terminal: wateringCan,
  other: seed,
};

/** What feeds everything else: a crown at the soil, and roots reaching down from it. */
function roots(part: Part): void {
  const { sculpt, look, droop } = part;
  sculpt.blob(point(0, 0.062), 0.05, look.soil, { stretch: point(1.25, 0.34, 1.1) });
  sculpt.limb([point(0, 0.06), point(0.003, 0.02), point(0, -0.03)], 0.017, 0.009, look.root);
  for (const [across, down, depth] of [
    [0, -0.1, 0.006],
    [-0.045, -0.085, 0.02],
    [0.045, -0.088, -0.015],
    [-0.085, -0.055, -0.015],
    [0.085, -0.058, 0.02],
    [-0.105, -0.02, 0.012],
    [0.105, -0.022, -0.012],
  ] as const) {
    root(part, [across * 0.12, 0.03 + down * 0.25, 0], [across, down, depth]);
  }
  for (const way of [-1, 1]) {
    const tip = point(way * (0.03 + droop * 0.02), 0.13 - droop * 0.055, 0.01);
    sculpt.leaf([point(0, 0.07), tip], 0.022, look.leaf);
  }
  spots(part, [
    [0.012, 0.03, 0.012, 0.011],
    [-0.008, -0.005, 0.01, 0.009],
  ]);
}

/** Holds everything up. */
function stem(part: Part): void {
  const { sculpt, look, droop } = part;
  const { foot, bend, top } = lean(droop, 0.21);
  sculpt.limb([foot, bend, top], 0.021, 0.011, look.stem);
  for (const [along, way, long] of [
    [0.3, -1, 0.085],
    [0.5, 1, 0.09],
    [0.72, -1, 0.075],
    [0.9, 1, 0.065],
  ] as const) {
    const from =
      along < 0.62
        ? foot.clone().lerp(bend, along / 0.62)
        : bend.clone().lerp(top, (along - 0.62) / 0.38);
    const tip = from
      .clone()
      .add(point(way * long * (1 - droop * 0.35), long * (0.55 - droop * 1.25), 0.02));
    sculpt.leaf([from, tip], 0.042 * (1 - droop * 0.35), look.leaf);
  }
  sculpt.blob(top, 0.014, look.leaf);
  spots(part, [
    [0.012, -0.05, 0.016, 0.012],
    [-0.004, -0.01, 0.018, 0.01],
  ]);
}

/** Does its work when the light reaches it. */
function singleLeaf(part: Part): void {
  const { sculpt, look, droop } = part;
  const { foot, bend, top } = lean(droop, 0.12);
  sculpt.limb([foot, bend, top], 0.007, 0.005, look.stem);
  const tip = top.clone().add(point(0.03 + droop * 0.03, 0.125 - droop * 0.17, 0.01));
  sculpt.leaf([top, tip], 0.1 * (1 - droop * 0.4), look.leaf, [0.62, 0.96, 1, 0.82, 0.48]);
  sculpt.limb(
    [
      top,
      top
        .clone()
        .lerp(tip, 0.5)
        .add(point(0, 0, -0.012)),
      tip,
    ],
    0.004,
    0.001,
    look.stem,
  );
  spots(part, [
    [0.085, -0.065, 0.014, 0.011],
    [0.1, -0.085, 0.012, 0.008],
  ]);
}

/** Stores food underground. */
function bulb(part: Part): void {
  const { sculpt, look, care, droop } = part;
  const flat = 1 - droop * 0.28;
  const skin: [number, number][] = [
    [-0.05, 0.012],
    [-0.035, 0.05],
    [-0.005, 0.066],
    [0.03, 0.05],
    [0.055, 0.02],
    [0.075, 0.009],
  ];
  const profile = skin.map(([y, radius]) => [y * flat, radius] as [number, number]);
  sculpt.turned(point(0, 0), profile, [look.bulb, look.bulbLight]);
  for (const across of [-0.04, -0.015, 0.015, 0.04]) {
    root(part, [across * 0.4, -0.045 * flat, 0], [across, -0.055, across > 0 ? 0.012 : -0.01]);
  }
  for (const way of [-1, 0, 1]) {
    const top = 0.07 * flat;
    const tip = point(way * 0.03 + droop * 0.05, top + 0.065 * (1 - droop * 1.5), 0.01);
    sculpt.leaf([point(way * 0.004, top), tip], 0.018, look.leaf);
  }
  if (care === 'wilting') sculpt.blob(point(0.03, 0.02, 0.05), 0.01, look.spot);
  spots(part, [
    [0.035, 0.012, 0.045, 0.017],
    [-0.03, -0.018, 0.05, 0.014],
    [0.005, 0.03, 0.045, 0.01],
  ]);
}

/** Water on its way to where it's needed. Neglected water turns murky and settles. */
function drops(part: Part): void {
  const { sculpt, look, droop } = part;
  for (const [x, y, size] of [
    [-0.06, 0.055, 0.03],
    [0.005, 0.0, 0.038],
    [0.068, -0.055, 0.03],
  ] as const) {
    const tall = 1 - droop * 0.55;
    const wide = 1 + droop * 0.3;
    const profile = [
      [-1, 0.05],
      [-0.82, 0.6],
      [-0.35, 0.98],
      [0.1, 0.9],
      [0.75, 0.45],
      [1.7, 0.03],
    ].map(
      ([height = 0, radius = 0]) =>
        [height * size * tall, radius * size * wide] as [number, number],
    );
    sculpt.turned(point(x, y - droop * 0.02), profile, [look.water, look.waterLight]);
  }
  spots(part, [
    [0.01, -0.015, 0.045, 0.011],
    [-0.058, 0.035, 0.034, 0.009],
  ]);
}

/** Layers that hold what's put in them. */
function soil(part: Part): void {
  const { sculpt, look, care, droop } = part;
  const layers: [number, number][] = [
    [-0.09, 0.001],
    [-0.085, 0.062],
    [-0.045, 0.076],
    [-0.005, 0.084],
    [0.035, 0.088],
    [0.048, 0.076],
    [0.052, 0.001],
  ];
  sculpt.turned(point(0, 0), layers, [
    look.soil,
    look.soil,
    look.soilLight,
    look.soil,
    look.leaf,
    look.leaf,
  ]);
  for (const [x, y, z] of [
    [-0.045, -0.025, 0.066],
    [0.04, -0.055, 0.055],
    [0.02, 0.008, 0.082],
  ] as const) {
    sculpt.blob(point(x, y, z), 0.01, look.stone);
  }
  const random = randomFrom(9);
  for (let blade = 0; blade < 9; blade++) {
    const [x, z] = [(random() - 0.5) * 0.12, (random() - 0.5) * 0.1];
    const tip = point(x + droop * 0.035, 0.05 + (0.045 + random() * 0.03) * (1 - droop * 0.8), z);
    if (care !== 'rotting' || blade % 3 === 0)
      sculpt.leaf([point(x, 0.048, z), tip], 0.011, look.leaf);
  }
  spots(part, [
    [-0.02, 0.05, 0.03, 0.018],
    [0.035, 0.05, -0.01, 0.015],
    [-0.02, -0.06, 0.07, 0.013],
  ]);
}

/** What visitors come to see. It closes when its state isn't known. */
function flower(part: Part): void {
  const { sculpt, look, care, droop } = part;
  const { foot, bend, top } = lean(droop, 0.165);
  sculpt.limb([foot, bend, top], 0.007, 0.0055, look.stem);
  for (const way of [-1, 1]) {
    const from = foot.clone().lerp(bend, 0.45 + way * 0.15);
    sculpt.leaf(
      [from, from.clone().add(point(way * 0.065, 0.045 - droop * 0.09, 0.015))],
      0.028,
      look.leaf,
    );
  }
  const petals = care === 'rotting' ? 4 : 8;
  const open = care === 'dormant' ? 0.32 : 1 - droop * 0.35;
  for (let petal = 0; petal < petals; petal++) {
    const angle = (petal / 8) * Math.PI * 2 + 0.2;
    const [x, y] = [Math.cos(angle) * 0.07 * open, Math.sin(angle) * 0.07];
    const rise = care === 'dormant' ? 0.045 + Math.abs(y) * 0.3 : y - droop * 0.035;
    sculpt.leaf([top, top.clone().add(point(x, rise, 0.014))], 0.044 * open, look.petal);
  }
  if (care !== 'dormant') sculpt.blob(top.clone().add(point(0, 0, 0.012)), 0.019, look.center);
  if (care === 'rotting') {
    // Fallen petals.
    sculpt.leaf([point(-0.05, -0.1, 0.02), point(-0.015, -0.094, 0.03)], 0.022, look.petal);
    sculpt.leaf([point(0.03, -0.102, 0.03), point(0.068, -0.098, 0.02)], 0.022, look.petal);
  }
  spots(part, [[0.082, -0.01, 0.026, 0.01]]);
}

/** For tending by hand. */
function wateringCan({ sculpt, look }: Part): void {
  const body: [number, number][] = [
    [-0.075, 0.001],
    [-0.074, 0.056],
    [0.012, 0.05],
    [0.02, 0.044],
    [0.012, 0.001],
  ];
  const middle = point(0.012, 0);
  sculpt.turned(middle, body, [look.can, look.can, look.canLight, look.water]);
  sculpt.limb(
    [point(-0.03, -0.05), point(-0.075, -0.015), point(-0.105, 0.042)],
    0.012,
    0.0075,
    look.can,
  );
  sculpt.blob(point(-0.111, 0.052), 0.021, look.canLight, { stretch: point(1, 0.55, 1), rough: 0 });
  sculpt.limb(
    [
      point(0.055, -0.05),
      point(0.115, -0.02),
      point(0.1, 0.055),
      point(0.03, 0.082),
      point(-0.02, 0.02),
    ],
    0.006,
    0.006,
    look.canLight,
  );
  for (const [x, y] of [
    [-0.13, 0.015],
    [-0.118, -0.03],
    [-0.137, -0.065],
  ] as const) {
    sculpt.blob(point(x, y), 0.0075, look.waterLight, { stretch: point(0.8, 1.4, 0.8), rough: 0 });
  }
}

/** Something that hasn't shown what it is yet. */
function seed(part: Part): void {
  const { sculpt, look, droop } = part;
  sculpt.blob(point(0, -0.035), 0.05, look.bark, { stretch: point(0.85, 1.05, 0.8), rough: 0.08 });
  const top = point(0.02 + droop * 0.04, 0.06 - droop * 0.045, 0.01);
  sculpt.limb([point(0, 0), point(0.002, 0.03), top], 0.006, 0.004, look.stem);
  for (const way of [-1, 1]) {
    sculpt.leaf(
      [top, top.clone().add(point(way * 0.045, 0.035 - droop * 0.07, 0.01))],
      0.026,
      look.leaf,
    );
  }
  root(part, [0, -0.075, 0], [0.02, -0.045, 0]);
  spots(part, [[0.02, -0.03, 0.036, 0.013]]);
}
