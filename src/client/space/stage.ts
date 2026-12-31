import {
  Color,
  Fog,
  Group,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { garden } from '../panels/theme.ts';
import { Backdrop } from './backdrop.ts';
import { eyeHeight } from './layout.ts';

const maxPitch = 1.2;

/** The renderer, the camera and the group that holds every panel. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.05, 50);
  /** Moves as one, so the space can be placed in front of a seated or standing viewer. */
  readonly space = new Group();
  readonly #backdrop = new Backdrop();
  #yaw = 0;
  #pitch = 0;
  #needsPlacing = false;

  constructor(canvas: HTMLCanvasElement, everyFrame: (seconds: number) => void) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.xr.enabled = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.background = new Color(garden.low);
    // The lawn fades into the mist at the foot of the hills, so it never ends in a hard edge.
    this.scene.fog = new Fog(garden.mist, 6, 34);
    this.scene.add(this.#backdrop.group, this.space);
    this.camera.position.set(0, eyeHeight, 0);
    this.camera.rotation.order = 'YXZ';
    addEventListener('resize', () => this.#resize());
    this.#resize();
    this.renderer.xr.addEventListener('sessionstart', () => (this.#needsPlacing = true));
    this.renderer.xr.addEventListener('sessionend', () => this.#resetView());
    this.renderer.setAnimationLoop((time, frame) => {
      if (this.#needsPlacing && frame) this.#placeInFront(frame);
      everyFrame(time / 1000);
      this.renderer.render(this.scene, this.camera);
    });
  }

  async enterVr(): Promise<void> {
    const session = await navigator.xr?.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'hand-tracking'],
    });
    if (session) await this.renderer.xr.setSession(session);
  }

  animate(seconds: number): void {
    this.#backdrop.animate(seconds);
  }

  turn(yaw: number, pitch: number): void {
    this.look(this.#yaw + yaw, this.#pitch + pitch);
  }

  look(yaw: number, pitch: number): void {
    this.#yaw = yaw;
    this.#pitch = Math.max(-maxPitch, Math.min(maxPitch, pitch));
    this.camera.rotation.set(this.#pitch, this.#yaw, 0);
  }

  /** Puts the space at the viewer's eye height and facing them, wherever they are sitting. */
  #placeInFront(frame: XRFrame): void {
    const reference = this.renderer.xr.getReferenceSpace();
    const pose = reference && frame.getViewerPose(reference);
    if (!pose) return;
    const { position, orientation } = pose.transform;
    const turn = new Quaternion(orientation.x, orientation.y, orientation.z, orientation.w);
    const forward = new Vector3(0, 0, -1).applyQuaternion(turn);
    this.space.position.set(position.x, position.y - eyeHeight, position.z);
    this.space.rotation.y = Math.atan2(-forward.x, -forward.z);
    this.#backdrop.place(position, this.space.rotation.y);
    this.#needsPlacing = false;
  }

  /** The headset moved the camera, so put it back for the desktop view. */
  #resetView(): void {
    this.space.position.set(0, 0, 0);
    this.space.rotation.y = 0;
    this.#backdrop.place({ x: 0, z: 0 }, 0);
    this.camera.position.set(0, eyeHeight, 0);
    this.camera.scale.set(1, 1, 1);
    this.look(0, 0);
    this.#resize();
  }

  #resize(): void {
    if (this.renderer.xr.isPresenting) return;
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight, false);
  }
}
