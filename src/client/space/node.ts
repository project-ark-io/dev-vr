import { Vector3 } from 'three';
import type { Health } from '../data/systems.ts';
import { drawCorners, drawHealth, drawPlate, drawText, textWidth } from '../panels/draw.ts';
import { Panel } from '../panels/panel.ts';
import { colors } from '../panels/theme.ts';
import type { Place } from './layout.ts';
import { Sparks } from './sparks.ts';
import type { Condition, PlantKind } from './plants.ts';
import { Shape } from './shapes.ts';

export interface NodeLabel {
  name: string;
  /** Shown under the name. The first is in `color`, after the health mark if there is one. */
  lines: string[];
  color: string;
  health: Health | null;
}

export interface NodeOptions {
  kind: PlantKind;
  small: boolean;
  /** Read each time it is drawn, so the plant changes along with its label. */
  condition: () => Condition;
  /** Dots circling the shape, for how busy it is. */
  sparks?: number;
  label: () => NodeLabel;
  /** Why it isn't thriving, or null. Shown while it is pointed at. */
  why?: () => string | null;
  isFocused: () => boolean;
  textScale: () => number;
  press: () => void;
}

/** Metres, except `text`, which is relative. */
const sizes = {
  full: { width: 0.5, shapeSpace: 0.29, labelSpace: 0.18, shape: 1, text: 1 },
  small: { width: 0.38, shapeSpace: 0.19, labelSpace: 0.13, shape: 0.62, text: 0.74 },
};
const pixelsPerMetre = 1100;

/** Something you can open: a plant floating over its name. */
export class Node {
  readonly panel: Panel;
  readonly shape: Shape;
  readonly #sparks: Sparks | null;
  readonly #size: (typeof sizes)['full'];

  constructor(options: NodeOptions) {
    const size = sizes[options.small ? 'small' : 'full'];
    this.#size = size;
    const height = size.shapeSpace + size.labelSpace;
    const width = options.kind === 'system' ? size.width + 0.12 : size.width;
    this.shape = new Shape(options.kind, options.condition());
    this.shape.group.scale.setScalar(size.shape);
    this.shape.group.position.set(0, height / 2 - size.shapeSpace / 2, 0.12);
    this.#sparks = options.sparks ? new Sparks(options.sparks) : null;
    this.panel = new Panel({ width, height, pixelsPerMetre }, (context, hovered) => {
      const { canvas } = context;
      const box = { x: 0, y: 0, width: canvas.width, height: canvas.height };
      const active = hovered !== null || options.isFocused();
      this.shape.update(options.condition());
      this.shape.highlight(active);
      if (active) drawCorners(context, box, options.isFocused() ? colors.focus : colors.line);
      const label = options.label();
      const why = active ? options.why?.() : null;
      if (why) label.lines = [...label.lines.slice(0, -1), why];
      this.#drawLabel(context, label, options.textScale() * size.text);
      return [{ id: 'node', ...box, press: options.press }];
    });
    this.panel.mesh.add(this.shape.group);
    if (this.#sparks) {
      this.#sparks.group.scale.copy(this.shape.group.scale);
      this.#sparks.group.position.copy(this.shape.group.position);
      this.panel.mesh.add(this.#sparks.group);
    }
    this.panel.redraw();
  }

  moveTo(place: Place): this {
    this.panel.moveTo(place);
    return this;
  }

  /** Where wires attach, in the space around the viewer. */
  get center(): Vector3 {
    this.panel.mesh.updateMatrix();
    return this.shape.group.position.clone().applyMatrix4(this.panel.mesh.matrix);
  }

  /** How far from the center a wire going this way starts, so it never crosses the name below. */
  gap(direction: Vector3): number {
    const { shape, shapeSpace, labelSpace, width } = this.#size;
    const around = 0.155 * shape;
    if (direction.y > -0.25) return around;
    const sideways = Math.hypot(direction.x, direction.z);
    const below = (shapeSpace / 2 + labelSpace) / -direction.y;
    return Math.max(around, Math.min(below, (width * 0.45) / sideways));
  }

  animate(seconds: number): void {
    this.shape.animate(seconds);
    this.#sparks?.animate(seconds);
  }

  dispose(): void {
    this.shape.dispose();
    this.#sparks?.dispose();
    this.panel.dispose();
  }

  #drawLabel(context: CanvasRenderingContext2D, label: NodeLabel, scale: number): void {
    const { width } = context.canvas;
    const { shapeSpace, text: small } = this.#size;
    const top = shapeSpace * pixelsPerMetre;
    const widest = Math.max(
      textWidth(context, label.name, 46 * scale),
      ...label.lines.map((text) => textWidth(context, text, 35 * scale)),
    );
    // Like a marker beside a plant. It keeps the text readable in front of bright flowers.
    const plate = Math.min(width - 4, widest + (label.health ? 96 : 36) * small);
    const height = (64 + label.lines.length * 52) * small;
    drawPlate(context, { x: (width - plate) / 2, y: top, width: plate, height });
    const line = { x: width / 2, width: width - 16, align: 'center' as const, halo: true };
    drawText(context, label.name, { ...line, y: top + 30 * small, size: 46 * scale });
    label.lines.forEach((text, index) => {
      const y = top + (90 + index * 52) * small;
      const mark = index === 0 && label.health ? 60 * small : 0;
      const color = index === 0 ? label.color : colors.quiet;
      drawText(context, text, { ...line, y, size: 35 * scale, width: line.width - mark, color });
      if (index > 0 || !label.health) return;
      const half = Math.min(context.measureText(text).width, line.width - mark) / 2;
      const x = width / 2 - half - 22 * small;
      drawHealth(context, label.health, { x, y, radius: 13 * small });
    });
  }
}
