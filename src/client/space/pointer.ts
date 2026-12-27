import { type Object3D, Raycaster, type Vector3 } from 'three';
import { Panel, type Region } from '../panels/panel.ts';

interface Hit {
  panel: Panel;
  region: Region | null;
  y: number;
  point: Vector3;
}

/** Canvas pixels. Hands shake, so small movement still counts as a press. */
const dragStart = 24;

/** One way of pointing: the mouse, a controller or a hand. All of them press and drag the same way. */
export class Pointer {
  readonly raycaster = new Raycaster();
  readonly #targets: Object3D;
  #hovered: Panel | null = null;
  #held: { panel: Panel; id: string; y: number; moved: number } | null = null;

  constructor(targets: Object3D) {
    this.#targets = targets;
  }

  /** Call after aiming the raycaster. Returns where it lands, if anywhere. */
  move(): Vector3 | null {
    const hit = this.#hit();
    this.#hover(hit);
    if (this.#held && hit?.panel === this.#held.panel) this.#drag(hit.y);
    return hit?.point ?? null;
  }

  /** Returns false when nothing was hit, so the caller can do something else. */
  down(): boolean {
    const hit = this.#hit();
    if (!hit) return false;
    if (hit.region) this.#held = { panel: hit.panel, id: hit.region.id, y: hit.y, moved: 0 };
    return true;
  }

  up(): void {
    const held = this.#held;
    this.#held = null;
    const hit = this.#hit();
    if (!held || hit?.panel !== held.panel || hit.region?.id !== held.id) return;
    if (hit.region.drag && Math.abs(held.moved) > dragStart) return;
    hit.region.press?.();
  }

  /** For a mouse wheel: scrolls whatever is under the pointer. */
  scroll(pixels: number): boolean {
    const drag = this.#hit()?.region?.drag;
    drag?.(-pixels);
    return drag !== undefined;
  }

  leave(): void {
    this.#held = null;
    this.#hover(null);
  }

  #hit(): Hit | null {
    const [first] = this.raycaster.intersectObject(this.#targets, true);
    const panel = first && Panel.of(first.object);
    if (!first?.uv || !panel) return null;
    const region = panel.regionAt(first.uv);
    return { panel, region, y: panel.pixel(first.uv).y, point: first.point };
  }

  #hover(hit: Hit | null): void {
    if (this.#hovered && this.#hovered !== hit?.panel) this.#hovered.hover(null);
    this.#hovered = hit?.panel ?? null;
    hit?.panel.hover(hit.region?.press ? hit.region.id : null);
  }

  #drag(y: number): void {
    if (!this.#held) return;
    const pixels = y - this.#held.y;
    this.#held.y = y;
    this.#held.moved += pixels;
    this.#held.panel.region(this.#held.id)?.drag?.(pixels);
  }
}
