import { Vector2 } from 'three';
import { Pointer } from './pointer.ts';
import type { Stage } from './stage.ts';

const turnSpeed = 0.003;

/** Desktop preview: point and press panels, or drag empty space to look around. */
export function connectMouse(canvas: HTMLCanvasElement, stage: Stage): void {
  const pointer = new Pointer(stage.space);
  let looking = false;

  const aim = ({ offsetX, offsetY }: MouseEvent) => {
    const at = new Vector2(
      (offsetX / canvas.clientWidth) * 2 - 1,
      1 - (offsetY / canvas.clientHeight) * 2,
    );
    pointer.raycaster.setFromCamera(at, stage.camera);
  };
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    aim(event);
    looking = !pointer.down();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (stage.renderer.xr.isPresenting) return;
    if (looking) return stage.turn(event.movementX * turnSpeed, event.movementY * turnSpeed);
    aim(event);
    pointer.move();
  });
  canvas.addEventListener('pointerup', (event) => {
    aim(event);
    if (!looking) pointer.up();
    looking = false;
  });
  canvas.addEventListener('pointercancel', () => {
    looking = false;
    pointer.leave();
  });
  canvas.addEventListener(
    'wheel',
    (event) => {
      aim(event);
      if (pointer.scroll(event.deltaY)) event.preventDefault();
    },
    { passive: false },
  );
}
