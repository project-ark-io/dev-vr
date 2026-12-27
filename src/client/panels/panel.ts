import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Vector2,
} from 'three';
import type { Place } from '../space/layout.ts';

/** Part of a panel that responds to pointing, in canvas pixels. */
export interface Region {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  press?: () => void;
  /** Called with pixels moved while held. */
  drag?: (pixels: number) => void;
}

export type Paint = (context: CanvasRenderingContext2D, hovered: string | null) => Region[];

export interface PanelSize {
  /** Metres. */
  width: number;
  height: number;
  pixelsPerMetre: number;
}

/** A flat canvas in space. Text is only ever drawn, so markup from a source cannot run. */
export class Panel {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly #context: CanvasRenderingContext2D;
  readonly #texture: CanvasTexture;
  readonly #paint: Paint;
  #regions: Region[] = [];
  #hovered: string | null = null;

  constructor({ width, height, pixelsPerMetre }: PanelSize, paint: Paint) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * pixelsPerMetre);
    canvas.height = Math.round(height * pixelsPerMetre);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot draw panels');
    this.#context = context;
    this.#paint = paint;
    this.#texture = new CanvasTexture(canvas);
    this.#texture.colorSpace = SRGBColorSpace;
    this.#texture.anisotropy = 8;
    const material = new MeshBasicMaterial({ map: this.#texture, transparent: true });
    this.mesh = new Mesh(new PlaneGeometry(width, height), material);
    this.mesh.userData['panel'] = this;
  }

  static of(mesh: { userData: Record<string, unknown> }): Panel | null {
    const panel = mesh.userData['panel'];
    return panel instanceof Panel ? panel : null;
  }

  moveTo({ x, y, z, yaw, pitch }: Place): this {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(pitch, yaw, 0, 'YXZ');
    return this;
  }

  redraw(): this {
    const { canvas } = this.#context;
    this.#context.clearRect(0, 0, canvas.width, canvas.height);
    this.#regions = this.#paint(this.#context, this.#hovered);
    this.#texture.needsUpdate = true;
    return this;
  }

  hover(id: string | null): void {
    if (id === this.#hovered) return;
    this.#hovered = id;
    this.redraw();
  }

  pixel(uv: Vector2): { x: number; y: number } {
    const { canvas } = this.#context;
    return { x: uv.x * canvas.width, y: (1 - uv.y) * canvas.height };
  }

  regionAt(uv: Vector2): Region | null {
    const { x, y } = this.pixel(uv);
    const inside = (region: Region) =>
      x >= region.x &&
      x <= region.x + region.width &&
      y >= region.y &&
      y <= region.y + region.height;
    return this.#regions.findLast(inside) ?? null;
  }

  region(id: string): Region | null {
    return this.#regions.find((region) => region.id === id) ?? null;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.#texture.dispose();
  }
}
