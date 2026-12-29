import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { colors } from '../panels/theme.ts';
import { between } from './shapes.ts';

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

/** Wires between nodes. An arrow shows direction; a moving dot repeats it unless motion is off. */
export class Wires {
  readonly group = new Group();
  readonly #tube = new CylinderGeometry(0.0025, 0.0025, 1, 5);
  readonly #arrow = new ConeGeometry(0.014, 0.04, 6).translate(0, -0.02, 0);
  readonly #dot = new SphereGeometry(0.009, 8, 6);
  readonly #materials = new Map<string, MeshBasicMaterial>();
  #dots: { mesh: Mesh; from: Vector3; to: Vector3; delay: number }[] = [];

  connect({ start, end, color, moving }: Wire): void {
    const along = end.center.sub(start.center).normalize();
    const from = start.center.addScaledVector(along, start.gap(along));
    const to = end.center.addScaledVector(along, -end.gap(along.clone().negate()));
    if (to.clone().sub(from).dot(along) <= 0) return;
    const material = this.#material(color);
    const wire = new Mesh(this.#tube, material);
    wire.applyMatrix4(between(from, to));
    const arrow = new Mesh(this.#arrow, material);
    arrow.position.copy(to);
    arrow.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along);
    const parts: Mesh[] = [wire, arrow];
    if (moving) {
      const dot = new Mesh(this.#dot, this.#material(color === colors.dim ? colors.line : color));
      dot.visible = false;
      this.#dots.push({ mesh: dot, from, to, delay: this.#dots.length * 0.37 });
      parts.push(dot);
    }
    for (const part of parts) part.raycast = () => {};
    this.group.add(...parts);
  }

  /** Leaves no depth, so a name stays readable when a wire crosses in front of it. */
  #material(color: string): MeshBasicMaterial {
    const known = this.#materials.get(color) ?? new MeshBasicMaterial({ color, depthWrite: false });
    this.#materials.set(color, known);
    return known;
  }

  animate(seconds: number): void {
    for (const { mesh, from, to, delay } of this.#dots) {
      mesh.visible = true;
      mesh.position.lerpVectors(from, to, (seconds / secondsPerTrip + delay) % 1);
    }
  }

  clear(): void {
    this.group.clear();
    this.#dots = [];
  }
}
