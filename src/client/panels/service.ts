import type { Connection, Deploy, Repo, Service } from '../../model/schema.ts';
import { activityText } from '../data/activity.ts';
import { deployText, shippingOf } from '../data/shipping.ts';
import { healthLabels } from '../data/systems.ts';
import { kindLabels } from '../space/items.ts';
import { safeLine } from '../text/safe.ts';
import { drawActivity } from './activity.ts';
import { drawBox, drawButton, drawHealth, drawText } from './draw.ts';
import { Panel, type Region } from './panel.ts';
import { colors, healthColors, shippingColors } from './theme.ts';

export interface ServiceDetail {
  service: Service;
  services: Service[];
  connections: Connection[];
  /** What ships here, with the repo it comes from. */
  shipped: { repo: Repo; deploy: Deploy }[];
}

export interface ServiceActions {
  close: () => void;
  open: (serviceId: string) => void;
  openRepo: (repoId: string) => void;
}

const size = { width: 1.3, height: 1.24, pixelsPerMetre: 1100 };
const shown = 4;
const activityTop = 736;
const shippedTop = 984;

/** One service: what it is, how it is doing and what it talks to. */
export function createServicePanel(
  { service, services, connections, shipped }: ServiceDetail,
  actions: ServiceActions,
  textScale: number,
): Panel {
  const named = (ids: string[]) => services.filter(({ id }) => ids.includes(id));
  const lists = [
    { title: 'Used by', items: named(callers(service, connections)) },
    { title: 'Uses', items: named(callees(service, connections)) },
  ];
  return new Panel(size, (context, hovered) => {
    const { width, height } = context.canvas;
    drawBox(context, { x: 0, y: 0, width, height }, colors.panel, colors.line);
    const color = healthColors[service.health];
    drawHealth(context, service.health, { x: 62, y: 66, radius: 22 });
    const line = { x: 110, width: width - 360 };
    drawText(context, safeLine(service.name), { ...line, y: 62, size: 50 });
    const state = `${healthLabels[service.health]} · ${kindLabels[service.kind]}`;
    drawText(context, state, { ...line, y: 122, size: 30, color });
    drawFacts(context, service, textScale);
    drawActivity(context, service, activityTop);
    const close = { x: width - 220, y: 28, width: 190, height: 100 };
    const button = { id: 'close', label: 'Close', box: close, size: 34, press: actions.close };
    const regions = lists.flatMap(({ title, items }, index) =>
      drawList(context, { title, items, x: 520 + index * 450, hovered, open: actions.open }),
    );
    const ships = drawShipped(context, { shipped, hovered, open: actions.openRepo });
    return [drawButton(context, hovered, button), ...regions, ...ships];
  }).redraw();
}

function drawFacts(context: CanvasRenderingContext2D, service: Service, scale: number): void {
  const facts = [
    { label: 'Environment', value: service.environment },
    { label: 'Cloud', value: service.cloudId },
    ...service.details,
  ];
  facts.slice(0, 4).forEach(({ label, value }, index) => {
    const line = { x: 40, y: 220 + index * 112, width: 440 };
    drawText(context, safeLine(label), { ...line, size: 26 * scale, color: colors.quiet });
    drawText(context, safeLine(value), { ...line, y: line.y + 44, size: 34 * scale });
  });
}

/** A row for each repo that ships here. Without one, the names of what is inside. */
function drawShipped(
  context: CanvasRenderingContext2D,
  {
    shipped,
    hovered,
    open,
  }: Pick<ServiceDetail, 'shipped'> & { hovered: string | null; open: (repoId: string) => void },
): Region[] {
  const { width } = context.canvas;
  const line = { x: 40, width: width - 80 };
  const title = shipped.length ? 'Shipped from' : 'No repo is linked to this service';
  drawText(context, title, { ...line, y: shippedTop, size: 30, color: colors.quiet });
  return shipped.slice(0, 2).map(({ repo, deploy }, index) => {
    const id = `repo ${repo.id}`;
    const box = { x: 40, y: shippedTop + 34 + index * 142, width: width - 80, height: 132 };
    drawBox(context, box, id === hovered ? colors.hover : colors.raised);
    drawText(context, safeLine(repo.name), { ...line, x: 64, y: box.y + 42, size: 36 });
    const color = shippingColors[shippingOf(deploy)];
    drawText(context, deployText(deploy), { ...line, x: 64, y: box.y + 94, size: 28, color });
    return { id, ...box, press: () => open(repo.id) };
  });
}

interface List {
  title: string;
  items: Service[];
  x: number;
  hovered: string | null;
  open: (serviceId: string) => void;
}

function drawList(context: CanvasRenderingContext2D, list: List): Region[] {
  const { title, items, x, hovered, open } = list;
  drawText(context, title, { x, y: 220, width: 420, size: 30, color: colors.quiet });
  if (items.length === 0) drawText(context, 'Nothing', { x, y: 290, width: 420, size: 32 });
  if (items.length > shown) {
    const more = `and ${items.length - shown} more`;
    drawText(context, more, { x, y: 280 + shown * 108, width: 420, size: 28, color: colors.quiet });
  }
  return items.slice(0, shown).map(({ id, name }, index) =>
    drawButton(context, hovered, {
      id: `${title} ${id}`,
      label: safeLine(name),
      box: { x, y: 256 + index * 108, width: 420, height: 96 },
      size: 32,
      press: () => open(id),
    }),
  );
}

const callers = ({ id }: Service, connections: Connection[]) =>
  connections.filter(({ to }) => to === id).map(({ from }) => from);
const callees = ({ id }: Service, connections: Connection[]) =>
  connections.filter(({ from }) => from === id).map(({ to }) => to);

export function describeService({
  service,
  services,
  connections,
  shipped,
}: ServiceDetail): string {
  const names = (ids: string[]) =>
    services
      .filter(({ id }) => ids.includes(id))
      .map(({ name }) => name)
      .join(', ') || 'nothing';
  const facts = service.details.map(({ label, value }) => `${label} ${value}`);
  return [
    `Opened ${service.name}`,
    kindLabels[service.kind],
    healthLabels[service.health],
    ...facts,
    service.activity ? `${activityText(service.activity)} in the last day` : 'Traffic not measured',
    ...shipped.map(({ repo, deploy }) => `Shipped from ${repo.name}: ${deployText(deploy)}`),
    `Used by ${names(callers(service, connections))}`,
    `Uses ${names(callees(service, connections))}`,
  ].join('. ');
}
