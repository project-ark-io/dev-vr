import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
} from 'three';
import { garden, lights } from '../panels/theme.ts';
import { Fireflies, softDot } from './fireflies.ts';
import { flowerBeds } from './flowers.ts';
import { circle, Paint, randomFrom, standing, toward } from './paint.ts';

const shade = (color: string) => new Color(color);

/**
 * A garden at dusk, all around the viewer: sky, hills and trees behind, flower beds and a path in
 * front. Only the fireflies move, and large areas stay dark enough to read in front of.
 */
export class Backdrop {
  readonly group = new Group();
  readonly #fireflies = new Fireflies();

  constructor() {
    const far = new Paint();
    sky(far);
    moon(far);
    ridge(far, { away: 38, height: 5.5, swell: 2.6, color: garden.farHills, seed: 3 });
    ridge(far, { away: 32, height: 3, swell: 1.7, color: garden.hills, seed: 8 });
    trees(far);
    const near = new Paint();
    lawn(near);
    fence(near);
    greenhouse(far);
    this.group.add(
      far.mesh(false),
      stars(),
      moonlight(),
      near.mesh(true),
      flowerBeds(),
      this.#fireflies.points,
    );
  }

  /** Turns with the space, so the path always leads straight ahead. */
  place({ x, z }: { x: number; z: number }, yaw: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
  }

  animate(seconds: number): void {
    this.#fireflies.animate(seconds);
  }
}

/** Dark overhead, blue-green lower down, and the last warm light behind the trees ahead. */
function sky(paint: Paint): void {
  const [turns, bands] = [48, [-12, 0, 5, 11, 19, 30, 48, 90]];
  const colors = [garden.low, garden.low, garden.low, garden.low, garden.middle, garden.high];
  const glow = [1, 1, 1, 0.95, 0.7, 0.3, 0, 0];
  const warmth = [1, 1, 0.75, 0.25, 0, 0];
  const colorAt = (yaw: number, band: number) => {
    const ahead = Math.max(0, Math.cos((yaw * Math.PI) / 180)) ** 2;
    const base = shade(colors[band] ?? garden.top);
    // Plum in between, because blue-green fading straight into orange turns gray.
    const warm = shade(garden.plum).lerp(shade(garden.glow), warmth[band] ?? 0);
    return base.lerp(warm, ahead * (glow[band] ?? 0));
  };
  for (let turn = 0; turn < turns; turn++) {
    const [left, right] = [(turn * 360) / turns, ((turn + 1) * 360) / turns];
    bands.slice(1).forEach((up, index) => {
      const spot = (yaw: number, band: number) =>
        [toward(yaw, bands[band] ?? up, 45), colorAt(yaw, band)] as const;
      const [a, b] = [spot(left, index), spot(right, index)];
      const [c, d] = [spot(left, index + 1), spot(right, index + 1)];
      for (const [point, color] of [a, b, c, b, c, d]) paint.corner(point, color);
    });
  }
}

/** Up beside the title, where no label goes. */
const moonPlace = [-35, 23.5] as const;

function moon(paint: Paint): void {
  const [yaw, up] = moonPlace;
  const disk = circle(32, (cos, sin) => toward(yaw + (cos * 2.5) / 0.91, up + sin * 2.5, 38.5));
  paint.fan(toward(yaw, up, 38.5), disk, shade(lights.moon));
  for (const [right, high, size] of [
    [-0.8, 0.7, 0.6],
    [0.9, -0.2, 0.42],
    [-0.4, -1.1, 0.36],
  ] as const) {
    const spot = circle(12, (cos, sin) =>
      toward(yaw - right + cos * size, up + high + sin * size, 38.2),
    );
    paint.fan(toward(yaw - right, up + high, 38.2), spot, shade(lights.moonSpots));
  }
}

/** A soft glow around the moon. Added to the sky behind it, so it has no edge. */
function moonlight(): Sprite {
  const look = { map: softDot(), color: lights.moonlight, blending: AdditiveBlending, fog: false };
  const glow = new Sprite(new SpriteMaterial({ ...look, depthWrite: false }));
  glow.position.copy(toward(...moonPlace, 40));
  glow.scale.setScalar(20);
  glow.renderOrder = -1;
  return glow;
}

function stars(): Points {
  const random = randomFrom(11);
  const places = Array.from({ length: 380 }, () => {
    const up = 14 + Math.asin(random()) * 48;
    return toward(random() * 360, up, 42).toArray();
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(places.flat(), 3));
  const look = { color: lights.stars, size: 2, sizeAttenuation: false, fog: false };
  return new Points(geometry, new PointsMaterial(look));
}

interface Ridge {
  away: number;
  /** Degrees above the horizon, and how far it rises and falls around that. */
  height: number;
  swell: number;
  color: string;
  seed: number;
}

/** Rounded hills all the way around, with mist lying at their feet. */
function ridge(paint: Paint, { away, height, swell, color, seed }: Ridge): void {
  const random = randomFrom(seed);
  const waves = [2, 5, 9, 14].map((times) => ({ times, size: 1 / times, start: random() * 7 }));
  const steps = 180;
  const top = (step: number) => {
    const angle = ((step % steps) * 2 * Math.PI) / steps;
    const rise = waves.reduce(
      (sum, { times, size, start }) => sum + Math.sin(angle * times + start) * size,
      0,
    );
    return height + rise * swell * 1.4;
  };
  for (let step = 0; step < steps; step++) {
    const [left, right] = [(step * 360) / steps, ((step + 1) * 360) / steps];
    paint.quad(
      [toward(left, top(step), away), toward(right, top(step + 1), away)],
      [toward(left, -3, away), toward(right, -3, away)],
      shade(color),
      shade(garden.mist),
    );
  }
}

/** Round trees, pointed ones and bushes, lit softly from one side. */
function trees(paint: Paint): void {
  const random = randomFrom(21);
  const count = 64;
  for (let index = 0; index < count; index++) {
    const yaw = ((index + random() * 0.7) * 360) / count;
    const away = 21 + random() * 7;
    const at = standing(yaw, away);
    // Lower straight ahead, where most of the map is.
    const size = (0.75 + random() * 0.5) * (Math.cos((yaw * Math.PI) / 180) > 0.86 ? 0.72 : 1);
    const blob = (across: number, up: number, wide: number, tall = wide) => {
      for (const [color, shift, scale, nearer] of [
        [garden.trees, 0, 1, 0],
        [garden.leaves, 0.18, 0.72, 0.12],
      ] as const) {
        const [x, y] = [(across + wide * shift) * size, (up + tall * shift) * size];
        const rim = circle(14, (cos, sin) =>
          at(x + cos * wide * scale * size, y + sin * tall * scale * size, nearer),
        );
        paint.fan(at(x, y, nearer), rim, shade(color));
      }
    };
    const kind = random();
    if (kind < 0.25) {
      blob(0, 2.3, 0.62, 2.3);
      continue;
    }
    if (kind < 0.45) {
      blob(-0.8, 0.5, 1);
      blob(0.7, 0.6, 1.1);
      continue;
    }
    const trunk = 0.16 * size;
    const bark = shade(garden.trunk);
    paint.quad([at(-trunk, 2 * size), at(trunk, 2 * size)], [at(-trunk, 0), at(trunk, 0)], bark);
    blob(-0.95, 2.3, 1.05);
    blob(0.95, 2.4, 1.1);
    blob(0, 3.2, 1.3);
  }
}

/** A small glass house with its lamp on. */
function greenhouse(paint: Paint): void {
  const at = standing(37, 17);
  const [half, wall, roof] = [2.1, 1.7, 2.9];
  const [glass, warm, frame] = [garden.glass, garden.lamp, garden.frame].map(shade);
  if (!glass || !warm || !frame) return;
  paint.quad([at(-half, wall), at(half, wall)], [at(-half, 0), at(half, 0)], glass, warm);
  paint.triangle(at(-half, wall), at(half, wall), at(0, roof), glass);
  const bar = (from: [number, number], to: [number, number]) => {
    const [across, up] = [to[0] - from[0], to[1] - from[1]];
    const long = Math.hypot(across, up);
    const [x, y] = [(-up / long) * 0.045, (across / long) * 0.045];
    paint.quad(
      [at(from[0] + x, from[1] + y, 0.1), at(to[0] + x, to[1] + y, 0.1)],
      [at(from[0] - x, from[1] - y, 0.1), at(to[0] - x, to[1] - y, 0.1)],
      frame,
    );
  };
  for (let part = 0; part <= 6; part++) {
    const x = -half + (part * half) / 3;
    bar([x, 0], [x, wall + (roof - wall) * (1 - Math.abs(x) / half)]);
  }
  for (const height of [0.03, wall / 2, wall]) bar([-half, height], [half, height]);
  bar([-half, wall], [0, roof]);
  bar([0, roof], [half, wall]);
  // Plants inside, dark against the light.
  const random = randomFrom(4);
  for (let plant = 0; plant < 9; plant++) {
    const [x, tall] = [-1.8 + plant * 0.45, 0.35 + random() * 0.5];
    const leaf = circle(8, (cos, sin) => at(x + cos * 0.24, tall / 2 + (sin * tall) / 2, 0.05));
    paint.fan(at(x, tall / 2, 0.05), leaf, shade(garden.leaves));
  }
}

/** Mown grass, with stepping stones leading out in four directions. */
function lawn(paint: Paint): void {
  const rings = [0, 2, 5, 10, 18, 40];
  const colors = rings.map((_, index) =>
    shade(garden.grass).lerp(shade(garden.farGrass), index / (rings.length - 1)),
  );
  const [steps, random] = [48, randomFrom(33)];
  const spot = (away: number, step: number) => toward((step * 360) / steps, 0, away).setY(0);
  rings.slice(1).forEach((outer, ring) => {
    const inner = rings[ring] ?? 0;
    for (let step = 0; step < steps; step++) {
      paint.quad(
        [spot(inner, step), spot(inner, step + 1)],
        [spot(outer, step), spot(outer, step + 1)],
        colors[ring] as Color,
        colors[ring + 1],
      );
    }
  });
  for (let way = 0; way < 4; way++) {
    for (let away = 1.1; away < 14; away += 0.72) {
      const at = standing(way * 90 + ((random() - 0.5) * 12) / away, away);
      const [wide, deep] = [0.3 + random() * 0.1, 0.2 + random() * 0.05];
      const rim = circle(9, (cos, sin) => {
        const rough = 0.88 + random() * 0.2;
        return at(cos * wide * rough, 0.02, sin * deep * rough);
      });
      paint.fan(at(0, 0.02), rim, shade(garden.stone), shade(garden.stoneEdge));
    }
  }
}

/** A low picket fence around the garden, with a gap where each path leaves. */
function fence(paint: Paint): void {
  const [away, count, color] = [15, 260, shade(garden.fence)];
  for (let index = 0; index < count; index++) {
    const yaw = ((index + 0.5) * 360) / count;
    if (Math.abs(((yaw + 45) % 90) - 45) < 4) continue;
    const at = standing(yaw, away);
    const [half, step] = [0.075, (Math.PI * away) / count];
    paint.quad([at(-half, 0.75), at(half, 0.75)], [at(-half, 0), at(half, 0)], color);
    paint.triangle(at(-half, 0.75), at(half, 0.75), at(0, 0.88), color);
    for (const height of [0.25, 0.58]) {
      const [top, low] = [height + 0.035, height - 0.035];
      paint.quad([at(-step, top), at(step, top)], [at(-step, low), at(step, low)], color);
    }
  }
}
