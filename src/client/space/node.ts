import { Vector3 } from 'three';
import { drawCorners, drawHealth, drawText } from '../panels/draw.ts';
import { Panel } from '../panels/panel.ts';
import { colors, healthColors } from '../panels/theme.ts';
import type { Health } from '../data/systems.ts';
import type { Place } from './layout.ts';
import { Shape, type ShapeKind } from './shapes.ts';

export interface NodeLabel {
  name: string;
  /** Shown under the name, with the health mark on the first line. */
  lines: string[];
  health: Health | null;
}

export interface NodeOptions {
  kind: ShapeKind;
  width: number;
  health: Health | null;
  label: () => NodeLabel;
  isFocused: () => boolean;
  textScale: () => number;
  press: () => void;
}

const pixelsPerMetre = 1000;
const shapeSpace = 0.29;
const labelSpace = 0.18;

/** Something you can open: a wireframe shape floating over its name. */
export class Node {
  readonly panel: Panel;
  readonly shape: Shape;

  constructor(options: NodeOptions) {
    const { kind, width, health } = options;
    const height = shapeSpace + labelSpace;
    const troubled = health === 'degraded' || health === 'down';
    this.shape = new Shape(kind, troubled ? healthColors[health] : colors.line);
    this.shape.group.position.set(0, height / 2 - shapeSpace / 2, 0.12);
    this.panel = new Panel({ width, height, pixelsPerMetre }, (context, hovered) => {
      const { canvas } = context;
      const box = { x: 0, y: 0, width: canvas.width, height: canvas.height };
      const active = hovered !== null || options.isFocused();
      this.shape.highlight(active);
      if (active) drawCorners(context, box, options.isFocused() ? colors.focus : colors.line);
      this.#drawLabel(context, options.label(), options.textScale());
      return [{ id: 'node', ...box, press: options.press }];
    });
    this.panel.mesh.add(this.shape.group);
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

  animate(seconds: number): void {
    this.shape.group.rotation.y = 0.5 + seconds * 0.35;
  }

  dispose(): void {
    this.shape.dispose();
    this.panel.dispose();
  }

  #drawLabel(context: CanvasRenderingContext2D, label: NodeLabel, scale: number): void {
    const { width } = context.canvas;
    const top = shapeSpace * pixelsPerMetre;
    const line = { x: width / 2, width: width - 24, align: 'center' as const };
    drawText(context, label.name, { ...line, y: top + 28, size: 44 * scale });
    label.lines.forEach((text, index) => {
      const y = top + 84 + index * 48;
      const color = index === 0 && label.health ? healthColors[label.health] : colors.quiet;
      drawText(context, text, { ...line, y, size: 33 * scale, width: width - 70, color });
      if (index > 0 || !label.health) return;
      const half = Math.min(context.measureText(text).width, width - 70) / 2;
      drawHealth(context, label.health, { x: width / 2 - half - 20, y, radius: 12 });
    });
  }
}
