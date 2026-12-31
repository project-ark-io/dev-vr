import {
  CatmullRomCurve3,
  ConeGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { colors } from '../panels/theme.ts';
import { randomFrom } from './paint.ts';
import { Sculpt } from './sculpt.ts';

const secondsPerTrip = 3;

interface End {
  /** A new vector each time. */
  readonly center: Vector3;
  /** Room to leave around it in this direction. */
  gap(direction: Vector3): number;
}

export interface Wire {
  start: End;
  end: End;
  color: string;
  moving: boolean;
}

/**
 * Roots between nodes. They wander a little and grow thinner toward the arrow, which shows
 * direction; a moving drop of water repeats it unless motion is off.
 */
export class Wires {
  readonly group = new Group();
  readonly #arrow = new ConeGeometry(0.013, 0.036, 6).translate(0, -0.018, 0);
  readonly #dot = new SphereGeometry(0.009, 8, 6).scale(1, 1.25, 1);
  readonly #materials = new Map<string, MeshBasicMaterial>();
  #roots: Mesh[] = [];
  #dots: { mesh: Mesh; path: CatmullRomCurve3; delay: number }[] = [];

  connect({ start, end, color, moving }: Wire): void {
    const along = end.center.sub(start.center).normalize();
    const from = start.center.addScaledVector(along, start.gap(along));
    const to = end.center.addScaledVector(along, -end.gap(along.clone().negate()));
    const length = to.clone().sub(from).dot(along);
    if (length <= 0) return;
    const random = randomFrom(101 + this.#roots.length * 37);
    const across = along.clone().cross(from).normalize();
    const loose = Math.min(0.016, length * 0.07);
    const points = [0, 0.25, 0.5, 0.75, 1].map((at, index) => {
      const aside = index % 4 === 0 ? 0 : (index % 2 ? 1 : -1) * loose * (0.4 + random() * 0.6);
      return from.clone().lerp(to, at).addScaledVector(across, aside);
    });
    const sculpt = new Sculpt().limb(points, 0.0055, 0.0025, '#ffffff');
    points.slice(1, 4).forEach((point, index) => {
      const way = index % 2 ? -1 : 1;
      const long = Math.min(0.035, length * 0.12);
      const tip = point
        .clone()
        .addScaledVector(across, way * long)
        .addScaledVector(along, long);
      const bend = point
        .clone()
        .lerp(tip, 0.5)
        .addScaledVector(across, way * long * 0.15);
      sculpt.limb([point, bend, tip], 0.0025, 0.0008, '#ffffff');
    });
    const material = this.#material(color);
    const root = new Mesh(sculpt.build(), material);
    this.#roots.push(root);
    const arrow = new Mesh(this.#arrow, material);
    arrow.position.copy(to);
    arrow.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along);
    const parts: Mesh[] = [root, arrow];
    if (moving) {
      const dot = new Mesh(this.#dot, this.#material(color === colors.dim ? colors.water : color));
      dot.visible = false;
      this.#dots.push({
        mesh: dot,
        path: new CatmullRomCurve3(points),
        delay: this.#dots.length * 0.37,
      });
      parts.push(dot);
    }
    for (const part of parts) part.raycast = () => {};
    this.group.add(...parts);
  }

  /** Leaves no depth, so a name stays readable when a root crosses in front of it. */
  #material(color: string): MeshBasicMaterial {
    const look = { color, depthWrite: false, side: DoubleSide };
    const known = this.#materials.get(color) ?? new MeshBasicMaterial(look);
    this.#materials.set(color, known);
    return known;
  }

  animate(seconds: number): void {
    for (const { mesh, path, delay } of this.#dots) {
      mesh.visible = true;
      path.getPoint((seconds / secondsPerTrip + delay) % 1, mesh.position);
    }
  }

  clear(): void {
    for (const root of this.#roots) root.geometry.dispose();
    this.group.clear();
    this.#roots = [];
    this.#dots = [];
  }
}
