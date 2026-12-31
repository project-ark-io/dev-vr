import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Points,
  PointsMaterial,
} from 'three';
import { lights } from '../panels/theme.ts';
import { randomFrom } from './paint.ts';

const count = 70;

/** Small lights that wander slowly and fade in and out, always behind the map. */
export class Fireflies {
  readonly points: Points;
  readonly #places = new BufferAttribute(new Float32Array(count * 3), 3);
  readonly #glows = new BufferAttribute(new Float32Array(count * 3), 3);
  readonly #homes: { yaw: number; away: number; up: number; start: number; pace: number }[];
  readonly #color = new Color(lights.firefly);

  constructor() {
    const random = randomFrom(52);
    this.#homes = Array.from({ length: count }, () => ({
      yaw: random() * Math.PI * 2,
      away: 4 + random() * 9,
      up: 0.35 + random() * 1.5,
      start: random() * 100,
      pace: 0.6 + random() * 0.8,
    }));
    const geometry = new BufferGeometry()
      .setAttribute('position', this.#places)
      .setAttribute('color', this.#glows);
    const material = new PointsMaterial({
      map: softDot(),
      size: 0.24,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    // Before the panels, which are nearer and may be see-through.
    this.points.renderOrder = -1;
    this.animate(0);
  }

  animate(seconds: number): void {
    this.#homes.forEach(({ yaw, away, up, start, pace }, index) => {
      const time = seconds * pace * 0.35 + start;
      const turn = yaw + Math.sin(time * 0.7) * 0.09;
      const out = away + Math.sin(time * 0.5 + 2) * 0.7;
      const high = up + Math.sin(time * 1.3) * 0.22;
      this.#places.setXYZ(index, -Math.sin(turn) * out, high, -Math.cos(turn) * out);
      const glow = 0.15 + 0.85 * Math.max(0, Math.sin(time * 2.2)) ** 2;
      this.#glows.setXYZ(index, this.#color.r * glow, this.#color.g * glow, this.#color.b * glow);
    });
    this.#places.needsUpdate = true;
    this.#glows.needsUpdate = true;
  }
}

/** Bright in the middle and gone at the edge. */
export function softDot(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, '#ffffff');
    fade.addColorStop(0.16, '#ffffffcc');
    fade.addColorStop(0.35, '#ffffff33');
    fade.addColorStop(1, '#ffffff00');
    context.fillStyle = fade;
    context.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}
