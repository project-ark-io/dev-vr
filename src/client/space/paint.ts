import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three';
import { eyeHeight } from './layout.ts';

const degrees = Math.PI / 180;

/** The same garden every time: a small random number generator with a fixed start. */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** A direction from the viewer's eyes. Angles are in degrees; positive yaw is to the left. */
export function toward(yaw: number, up: number, away: number): Vector3 {
  const flat = Math.cos(up * degrees) * away;
  return new Vector3(
    -Math.sin(yaw * degrees) * flat,
    eyeHeight + Math.sin(up * degrees) * away,
    -Math.cos(yaw * degrees) * flat,
  );
}

/** A spot on the ground, with the direction that is sideways for someone looking at it. */
export function standing(yaw: number, away: number) {
  const foot = toward(yaw, 0, away).setY(0);
  const right = new Vector3(Math.cos(yaw * degrees), 0, -Math.sin(yaw * degrees));
  const at = (across: number, up: number, nearer = 0) =>
    foot
      .clone()
      .multiplyScalar(1 - nearer / away)
      .addScaledVector(right, across)
      .setY(up);
  return at;
}

/** Collects flat colored triangles, so a whole scene is one thing to draw. */
export class Paint {
  readonly #corners: number[] = [];
  readonly #shades: number[] = [];

  corner(point: Vector3, color: Color): this {
    this.#corners.push(point.x, point.y, point.z);
    this.#shades.push(color.r, color.g, color.b);
    return this;
  }

  triangle(a: Vector3, b: Vector3, c: Vector3, color: Color): this {
    return this.corner(a, color).corner(b, color).corner(c, color);
  }

  /** From one color along `top` to another along `bottom`. */
  quad(top: [Vector3, Vector3], bottom: [Vector3, Vector3], color: Color, low = color): this {
    this.corner(top[0], color).corner(top[1], color).corner(bottom[0], low);
    return this.corner(top[1], color).corner(bottom[0], low).corner(bottom[1], low);
  }

  /** A filled ring of points around a middle. */
  fan(middle: Vector3, rim: Vector3[], color: Color, edge = color): this {
    rim.forEach((point, index) => {
      const next = rim[(index + 1) % rim.length] as Vector3;
      this.corner(middle, color).corner(point, edge).corner(next, edge);
    });
    return this;
  }

  geometry(): BufferGeometry {
    return new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(this.#corners, 3))
      .setAttribute('color', new Float32BufferAttribute(this.#shades, 3));
  }

  /** Far things ignore the mist, because their colors already have it. */
  mesh(fog: boolean): Mesh {
    return new Mesh(this.geometry(), paintMaterial(fog));
  }
}

/** Dithering hides the steps that slow, dark fades would otherwise show. */
export const paintMaterial = (fog: boolean) =>
  new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, dithering: true, fog });

export const circle = (steps: number, at: (cos: number, sin: number) => Vector3): Vector3[] =>
  Array.from({ length: steps }, (_, index) => {
    const angle = (index * 2 * Math.PI) / steps;
    return at(Math.cos(angle), Math.sin(angle));
  });
