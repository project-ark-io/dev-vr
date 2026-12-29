import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  TetrahedronGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Service } from '../../model/schema.ts';
import { colors } from '../panels/theme.ts';

export type ShapeKind = Service['kind'] | 'system' | 'repo' | 'terminal';

const box = (width: number, height: number, depth: number) => new BoxGeometry(width, height, depth);
const solids: Record<ShapeKind, () => BufferGeometry> = {
  system: () => new IcosahedronGeometry(0.13),
  compute: () => box(0.12, 0.12, 0.12),
  function: () => new OctahedronGeometry(0.095),
  database: () => new CylinderGeometry(0.07, 0.07, 0.13, 10),
  queue: () =>
    mergeGeometries([-0.07, 0, 0.07].map((x) => box(0.05, 0.09, 0.09).translate(x, 0, 0))),
  storage: () => new CylinderGeometry(0.085, 0.055, 0.11, 8),
  website: () => box(0.17, 0.12, 0.025),
  /** A stack of disks. */
  repo: () =>
    mergeGeometries([-0.05, 0, 0.05].map((y) => box(0.15, 0.028, 0.15).translate(0, y, 0))),
  /** A screen on a stand. */
  terminal: () =>
    mergeGeometries([
      box(0.18, 0.12, 0.03).translate(0, 0.02, 0),
      box(0.09, 0.02, 0.07).translate(0, -0.07, 0),
    ]),
  other: () => new TetrahedronGeometry(0.1),
};
const edgeRadius = 0.0022;
const up = new Vector3(0, 1, 0);

/** Pointing goes through to the flat panel behind, so there is one thing to aim at. */
const ignorePointing = () => {};

/** A dark solid with glowing edges, like an old vector display. Hidden edges stay hidden. */
export class Shape {
  readonly group = new Group();
  readonly #edges: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  readonly #color: string;

  constructor(kind: ShapeKind, color: string = colors.line) {
    this.#color = color;
    const solid = solids[kind]();
    const body = new Mesh(solid, new MeshBasicMaterial({ color: colors.panel }));
    this.#edges = tubes(new EdgesGeometry(solid, 15), color);
    body.raycast = ignorePointing;
    this.#edges.raycast = ignorePointing;
    this.group.add(body, this.#edges);
    this.group.rotation.set(0.35, 0.5, 0);
  }

  highlight(on: boolean): void {
    this.#edges.material.color = new Color(on ? colors.focus : this.#color);
  }

  dispose(): void {
    for (const part of this.group.children) {
      if (!(part instanceof Mesh)) continue;
      part.geometry.dispose();
      part.material.dispose();
    }
    this.#edges.dispose();
  }
}

/** Thin tubes, because plain lines are one pixel wide and shimmer in a headset. */
function tubes(edges: BufferGeometry, color: string) {
  const points = edges.getAttribute('position');
  const tube = new CylinderGeometry(edgeRadius, edgeRadius, 1, 5);
  const mesh = new InstancedMesh(tube, new MeshBasicMaterial({ color }), points.count / 2);
  for (let index = 0; index < points.count; index += 2) {
    const from = new Vector3().fromBufferAttribute(points, index);
    const to = new Vector3().fromBufferAttribute(points, index + 1);
    mesh.setMatrixAt(index / 2, between(from, to));
  }
  edges.dispose();
  return mesh;
}

/** Stretches a one-metre upright tube between two points. */
export function between(from: Vector3, to: Vector3): Matrix4 {
  const along = to.clone().sub(from);
  const length = along.length();
  return new Matrix4().compose(
    from.clone().add(to).divideScalar(2),
    new Quaternion().setFromUnitVectors(up, along.divideScalar(length || 1)),
    new Vector3(1, length, 1),
  );
}
