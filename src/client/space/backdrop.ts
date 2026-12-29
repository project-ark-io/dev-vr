import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  Vector3,
} from 'three';
import { colors, sky } from '../panels/theme.ts';
import { eyeHeight } from './layout.ts';

const degrees = Math.PI / 180;

/** The same sky every time: a small random number generator with a fixed start. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** A direction from the viewer's eyes. Angles are in degrees; positive yaw is to the left. */
function toward(yaw: number, up: number, away: number): Vector3 {
  const flat = Math.cos(up * degrees) * away;
  return new Vector3(
    -Math.sin(yaw * degrees) * flat,
    eyeHeight + Math.sin(up * degrees) * away,
    -Math.cos(yaw * degrees) * flat,
  );
}

const plain = (color: string) => new MeshBasicMaterial({ color, fog: false, side: DoubleSide });

function shapeOf(corners: Vector3[]): BufferGeometry {
  const geometry = new BufferGeometry();
  const numbers = corners.flatMap(({ x, y, z }) => [x, y, z]);
  return geometry.setAttribute('position', new Float32BufferAttribute(numbers, 3));
}

/** Two triangles. */
const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => [a, b, c, c, b, d];

/**
 * Stars, a low sun and two rows of hills, far behind everything. It never moves by itself and
 * stays dim, so it gives a sense of place without competing with the map.
 */
export class Backdrop {
  readonly group = new Group();

  constructor() {
    this.group.add(
      stars({ count: 520, size: 2, seed: 11 }),
      stars({ count: 70, size: 3.5, seed: 29 }),
      sun(),
      ...hills({ away: 34, height: 6.5, color: sky.farHills, seed: 5 }),
      ...hills({ away: 28, height: 3.6, color: sky.hills, seed: 17 }),
    );
  }

  /** Turns with the space, so the sun is always straight ahead. */
  place({ x, z }: { x: number; z: number }, yaw: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
  }
}

function stars({ count, size, seed }: { count: number; size: number; seed: number }): Points {
  const random = randomFrom(seed);
  const places = Array.from({ length: count }, () => {
    const up = Math.asin(0.05 + random() * 0.93) / degrees;
    return toward(random() * 360, up, 42);
  });
  const material = new PointsMaterial({
    color: sky.stars,
    size,
    sizeAttenuation: false,
    fog: false,
  });
  return new Points(shapeOf(places), material);
}

/** A disk cut into bars that get thinner toward the ground. */
function sun(): Mesh {
  const [radius, middle, bars] = [12, 8, 9];
  const corners: Vector3[] = [];
  const shades: number[] = [];
  const [high, low] = [new Color(sky.sun), new Color(sky.sunLow)];
  for (let bar = 0; bar < bars; bar++) {
    const top = radius - (bar * 2 * radius) / bars;
    const bottom = top - ((2 * radius) / bars) * (1 - bar * 0.085);
    const slices = 24;
    for (let slice = 0; slice < slices; slice++) {
      const [upper = 0, lower = 0] = [slice, slice + 1].map(
        (part) => top + ((bottom - top) * part) / slices,
      );
      const [wide = 0, narrow = 0] = [upper, lower].map((height) =>
        Math.sqrt(Math.max(0, radius ** 2 - height ** 2)),
      );
      corners.push(
        ...quad(
          toward(wide, middle + upper, 40),
          toward(-wide, middle + upper, 40),
          toward(narrow, middle + lower, 40),
          toward(-narrow, middle + lower, 40),
        ),
      );
      const [from, to] = [upper, lower].map((height) =>
        high.clone().lerp(low, (radius - height) / (2 * radius)),
      );
      for (const shade of [from, from, to, to, from, to]) shades.push(...(shade ?? low).toArray());
    }
  }
  const geometry = shapeOf(corners).setAttribute('color', new Float32BufferAttribute(shades, 3));
  const material = new MeshBasicMaterial({ vertexColors: true, fog: false, side: DoubleSide });
  return new Mesh(geometry, material);
}

interface Hills {
  away: number;
  /** Degrees above the horizon. */
  height: number;
  color: string;
  seed: number;
}

/** Dark hills all the way around, with bright edges thick enough not to shimmer in a headset. */
function hills({ away, height, color, seed }: Hills): Mesh[] {
  const random = randomFrom(seed);
  const count = 90;
  // Above the far edge of the floor grid, whose faded lines would cut through the hills.
  const ground = -3;
  const peaks = Array.from({ length: count }, (_, index) =>
    toward((index * 360) / count, height * (index % 2 ? 0.15 + random() * 0.35 : random()), away),
  );
  const feet = peaks.map((_, index) => toward(((index + 0.5) * 360) / count, ground, away));
  const next = (list: Vector3[], index: number) => list[(index + 1) % count] as Vector3;
  const slopes = peaks.flatMap((peak, index) => {
    const foot = feet[index] as Vector3;
    return [peak, next(peaks, index), foot, next(peaks, index), foot, next(feet, index)];
  });
  const edges = peaks.flatMap((peak, index) => {
    const foot = feet[index] as Vector3;
    return [
      ...strip(peak, next(peaks, index)),
      ...strip(peak, foot),
      ...strip(next(peaks, index), foot),
    ];
  });
  const body = new Mesh(shapeOf(slopes), plain(colors.space));
  const lines = new Mesh(shapeOf(edges), plain(color));
  return [body, lines];
}

/** A thin flat line facing the viewer, a little closer than the hill it lies on. */
function strip(from: Vector3, to: Vector3): Vector3[] {
  const eyes = new Vector3(0, eyeHeight, 0);
  const [start, end] = [from, to].map((point) => point.clone().sub(eyes).multiplyScalar(0.995));
  if (!start || !end) return [];
  const side = end.clone().sub(start).cross(start).setLength(0.025);
  const at = (point: Vector3, way: 1 | -1) => point.clone().addScaledVector(side, way).add(eyes);
  return quad(at(start, 1), at(start, -1), at(end, 1), at(end, -1));
}
