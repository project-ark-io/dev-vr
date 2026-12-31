import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Vector3,
} from 'three';
import { circle, randomFrom } from './paint.ts';

const light = new Vector3(-0.45, 0.75, 0.6).normalize();
const upright = new Vector3(0, 1, 0);
const sideways = new Vector3(1, 0, 0);

export const point = (x: number, y: number, z = 0) => new Vector3(x, y, z);

type Triangle = [Vector3, Vector3, Vector3];

interface Lump {
  /** Makes it wide, tall or flat. */
  stretch?: Vector3;
  rough?: number;
}

/** Builds one small plant out of flat facets, each shaded once by which way it faces. */
export class Sculpt {
  readonly #corners: number[] = [];
  readonly #shades: number[] = [];

  /** Both sides show, so a facet facing away from the light still gets some of it. */
  facet([a, b, c]: Triangle, color: string, sides: 1 | 2 = 1): this {
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const facing = normal.dot(light);
    const lit = 0.5 + 0.62 * Math.max(0, sides === 2 ? Math.abs(facing) : facing);
    const shade = new Color(color).multiplyScalar(lit);
    for (const corner of [a, b, c]) {
      this.#corners.push(corner.x, corner.y, corner.z);
      this.#shades.push(shade.r, shade.g, shade.b);
    }
    return this;
  }

  /** A round stem or root along a smooth curve, getting thicker or thinner on the way. */
  limb(path: Vector3[], start: number, end: number, color: string): this {
    // Thin ones are only a few pixels wide, so nobody can count their sides.
    const sides = start < 0.004 ? 3 : 5;
    const curve = new CatmullRomCurve3(path);
    const steps = path.length * 2;
    const rings = Array.from({ length: steps + 1 }, (_, step) => {
      const at = step / steps;
      const along = curve.getTangent(at);
      const across = along
        .clone()
        .cross(Math.abs(along.y) > 0.9 ? sideways : upright)
        .normalize();
      const third = across.clone().cross(along);
      const thick = start + (end - start) * at;
      const middle = curve.getPoint(at);
      return circle(sides, (cos, sin) =>
        middle
          .clone()
          .addScaledVector(across, cos * thick)
          .addScaledVector(third, sin * thick),
      );
    });
    rings.slice(1).forEach((ring, index) => {
      const before = rings[index] as Vector3[];
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const [a, b] = [before[side] as Vector3, before[next] as Vector3];
        const [c, d] = [ring[side] as Vector3, ring[next] as Vector3];
        this.facet([a, b, c], color).facet([b, d, c], color);
      }
    });
    return this;
  }

  /** A folded blade from `base` to `tip`. A longer list of widths makes its edge rounder. */
  leaf([base, tip]: [Vector3, Vector3], width: number, color: string, widths = [1]): this {
    const along = tip.clone().sub(base);
    const across = along.clone().cross(point(0, 0, 1));
    if (across.lengthSq() < 1e-9) across.set(1, 0, 0);
    across.setLength(width / 2);
    const places = widths.map((wide, index) => {
      const middle = base.clone().addScaledVector(along, (index + 0.9) / (widths.length + 1));
      return {
        left: middle.clone().addScaledVector(across, wide),
        fold: middle.clone().add(point(0, 0, -width * 0.22 * wide)),
        right: middle.clone().addScaledVector(across, -wide),
      };
    });
    const end = (at: Vector3) => ({ left: at, fold: at, right: at });
    const rows = [end(base), ...places, end(tip)];
    rows.slice(1).forEach((row, index) => {
      const before = rows[index] ?? row;
      for (const side of ['left', 'right'] as const) {
        this.facet([before[side], row[side], row.fold], color, 2);
        this.facet([before[side], row.fold, before.fold], color, 2);
      }
    });
    return this;
  }

  /** A lumpy ball. */
  blob(middle: Vector3, radius: number, color: string, lump: Lump = {}): this {
    const { stretch = point(1, 1, 1), rough = 0.16 } = lump;
    const ball = new IcosahedronGeometry(1, 1);
    const places = ball.getAttribute('position');
    const moved = new Map<string, Vector3>();
    const random = randomFrom(Math.round((middle.x + 2) * 7919 + (middle.y + 2) * 4801));
    const at = (index: number) => {
      const corner = new Vector3().fromBufferAttribute(places, index);
      const key = corner
        .toArray()
        .map((part) => part.toFixed(3))
        .join();
      const known = moved.get(key);
      if (known) return known;
      const out = radius * (1 - rough / 2 + random() * rough);
      const place = corner.multiply(stretch).multiplyScalar(out).add(middle);
      moved.set(key, place);
      return place;
    };
    for (let index = 0; index < places.count; index += 3) {
      this.facet([at(index), at(index + 1), at(index + 2)], color);
    }
    ball.dispose();
    return this;
  }

  /** A solid turned around its upright axis, from a list of heights and radii. Lowest first. */
  turned(middle: Vector3, profile: [height: number, radius: number][], colors: string[]): this {
    const sides = 10;
    const rings = profile.map(([height, radius]) =>
      circle(sides, (cos, sin) => middle.clone().add(point(cos * radius, height, -sin * radius))),
    );
    rings.slice(1).forEach((ring, index) => {
      const below = rings[index] as Vector3[];
      const color = colors[index % colors.length] ?? '';
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const [a, b] = [below[side] as Vector3, below[next] as Vector3];
        const [c, d] = [ring[side] as Vector3, ring[next] as Vector3];
        this.facet([a, b, c], color).facet([b, d, c], color);
      }
    });
    return this;
  }

  build(): BufferGeometry {
    return new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(this.#corners, 3))
      .setAttribute('color', new Float32BufferAttribute(this.#shades, 3));
  }
}
