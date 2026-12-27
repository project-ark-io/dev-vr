import {
  BufferGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  SphereGeometry,
  Vector3,
} from 'three';
import { colors } from '../panels/theme.ts';
import { Pointer } from './pointer.ts';
import type { Stage } from './stage.ts';

const restingLength = 1.2;
const joints = 25;

/**
 * Hands and controllers. Both send the same select events and pointing ray, so one path covers a
 * pinch and a trigger. Returns a function to call every frame.
 */
export function connectHands(stage: Stage): () => void {
  const updates = [0, 1].map((index) => connectHand(stage, index));
  return () => {
    if (stage.renderer.xr.isPresenting) updates.forEach((update) => update());
  };
}

function connectHand(stage: Stage, index: number): () => void {
  const pointer = new Pointer(stage.space);
  const controller = stage.renderer.xr.getController(index);
  const ray = new Line(
    new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]),
    new LineBasicMaterial({ color: colors.quiet }),
  );
  const dot = new Mesh(
    new SphereGeometry(0.01),
    // Panels are transparent, so the dot must be too or it is drawn before them and covered.
    new MeshBasicMaterial({ color: colors.focus, depthTest: false, transparent: true }),
  );
  dot.renderOrder = 1;
  dot.visible = false;
  controller.add(ray);
  stage.scene.add(controller, dot, createJoints(stage, index));

  const aim = () => {
    controller.updateWorldMatrix(true, false);
    pointer.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    pointer.raycaster.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
  };
  controller.addEventListener('selectstart', () => {
    aim();
    pointer.down();
  });
  controller.addEventListener('selectend', () => {
    aim();
    pointer.up();
  });
  controller.addEventListener('disconnected', () => {
    pointer.leave();
    dot.visible = false;
  });
  return () => {
    if (!controller.visible) {
      dot.visible = false;
      return pointer.leave();
    }
    aim();
    const point = pointer.move();
    dot.visible = point !== null;
    if (point) dot.position.copy(point);
    ray.scale.z = point ? pointer.raycaster.ray.origin.distanceTo(point) : restingLength;
  };
}

/** Plain spheres, so no hand model has to be downloaded from another server. */
function createJoints(stage: Stage, index: number): Object3D {
  const hand = stage.renderer.xr.getHand(index);
  const geometry = new SphereGeometry(1, 8, 6);
  const material = new MeshBasicMaterial({ color: colors.quiet });
  hand.addEventListener('connected', () => {
    const spheres = Object.values(hand.joints).slice(0, joints);
    for (const joint of spheres) {
      if (joint && joint.children.length === 0) {
        const sphere = new Mesh(geometry, material);
        sphere.scale.setScalar(0.006);
        joint.add(sphere);
      }
    }
  });
  return hand;
}
