import { DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three';
import { growPlant, type Condition, type PlantKind } from './plants.ts';

/** Pointing goes through to the flat panel behind, so there is one thing to aim at. */
const ignorePointing = () => {};
const swayAngle = 0.35;
const secondsPerSway = 9;

/** A plant, or part of one. It is grown again when its condition changes. */
export class Shape {
  readonly group = new Group();
  readonly #kind: PlantKind;
  readonly #plant: Mesh<ReturnType<typeof growPlant>, MeshBasicMaterial>;
  #grown: string;

  constructor(kind: PlantKind, condition: Condition) {
    this.#kind = kind;
    this.#grown = JSON.stringify(condition);
    const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false });
    this.#plant = new Mesh(growPlant(kind, condition), material);
    this.#plant.raycast = ignorePointing;
    this.group.add(this.#plant);
    this.group.rotation.set(0.12, -0.2, 0);
  }

  update(condition: Condition): void {
    const wanted = JSON.stringify(condition);
    if (wanted === this.#grown) return;
    this.#grown = wanted;
    this.#plant.geometry.dispose();
    this.#plant.geometry = growPlant(this.#kind, condition);
  }

  /** Brighter and a little larger. The panel's corners mark it too. */
  highlight(on: boolean): void {
    this.#plant.material.color.setScalar(on ? 1.3 : 1);
    this.#plant.scale.setScalar(on ? 1.08 : 1);
  }

  /** Turns gently from side to side, so its front is always in view. */
  animate(seconds: number): void {
    this.group.rotation.y = Math.sin((seconds / secondsPerSway) * Math.PI * 2) * swayAngle;
  }

  dispose(): void {
    this.#plant.geometry.dispose();
    this.#plant.material.dispose();
  }
}
