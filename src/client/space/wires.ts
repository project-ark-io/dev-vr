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

/** Wires between nodes. An arrow shows direction; a moving dot repeats it unless motion is off. */
export class Wires {
  readonly group = new Group();
  readonly #tube = new CylinderGeometry(0.0025, 0.0025, 1, 5);
  readonly #arrow = new ConeGeometry(0.014, 0.04, 6).translate(0, -0.02, 0);
  readonly #dot = new SphereGeometry(0.009, 8, 6);
  readonly #dim = new MeshBasicMaterial({ color: colors.dim });
  readonly #bright = new MeshBasicMaterial({ color: colors.line });
  #dots: { mesh: Mesh; from: Vector3; to: Vector3; delay: number }[] = [];

  /** `space` is how much to leave clear around each node. */
  connect(start: Vector3, end: Vector3, space: number): void {
    const along = end.clone().sub(start).normalize();
    const from = start.clone().addScaledVector(along, space);
    const to = end.clone().addScaledVector(along, -space);
    if (to.clone().sub(from).dot(along) <= 0) return;
    const wire = new Mesh(this.#tube, this.#dim);
    wire.applyMatrix4(between(from, to));
    const arrow = new Mesh(this.#arrow, this.#bright);
    arrow.position.copy(to);
    arrow.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along);
    const dot = new Mesh(this.#dot, this.#bright);
    dot.visible = false;
    this.#dots.push({ mesh: dot, from, to, delay: this.#dots.length * 0.37 });
    for (const part of [wire, arrow, dot]) part.raycast = () => {};
    this.group.add(wire, arrow, dot);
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
