import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry } from 'three';
import { lights } from '../panels/theme.ts';

const radius = 0.165;
const secondsPerLap = 6;
const dot = new SphereGeometry(0.0065, 8, 6);
const material = new MeshBasicMaterial({ color: lights.firefly });

/** Fireflies circling a plant: the more of them, the busier it is. They stay in place without motion. */
export class Sparks {
  readonly group = new Group();
  readonly #dots: InstancedMesh;
  readonly #matrix = new Matrix4();

  constructor(count: number) {
    this.#dots = new InstancedMesh(dot, material, count);
    this.#dots.raycast = () => {};
    this.#dots.frustumCulled = false;
    this.group.add(this.#dots);
    this.group.rotation.set(0.45, 0, 0.2);
    this.animate(0);
  }

  animate(seconds: number): void {
    const { count } = this.#dots;
    for (let index = 0; index < count; index++) {
      const angle = (seconds / secondsPerLap + index / count) * Math.PI * 2;
      this.#matrix.makeTranslation(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      this.#dots.setMatrixAt(index, this.#matrix);
    }
    this.#dots.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.#dots.dispose();
  }
}
