import { byReadiness, readiness, type Readiness } from '../data/readiness.ts';
import type { PullRequest } from '../../model/schema.ts';

export const eyeHeight = 1.5;
export const cardsPerPage = 7;

const degrees = Math.PI / 180;
const columnAngle = 20 * degrees;
const rowAngle = 5.6 * degrees;
const topAngle = 14 * degrees;
/** Metres from the viewer. Ready pull requests sit closest. */
const distance: Record<Readiness, number> = { ready: 1.7, waiting: 2.1, 'needs-work': 2.5 };

export interface Place {
  x: number;
  y: number;
  z: number;
  /** Turn left or right, then tilt, so the panel faces the viewer. */
  yaw: number;
  pitch: number;
}

/** A spot on the sphere around the viewer. Angles are in radians; positive yaw is to the left. */
export function around(yaw: number, pitch: number, away: number): Place {
  const flat = Math.cos(pitch) * away;
  return {
    x: -Math.sin(yaw) * flat,
    y: eyeHeight + Math.sin(pitch) * away,
    z: -Math.cos(yaw) * flat,
    yaw,
    pitch,
  };
}

/** Rows are spaced by viewing angle, so a near card never hides a far one. */
const row = (yaw: number, index: number, away: number): Place =>
  around(yaw, topAngle - index * rowAngle, away);

export const headerPlace = (yaw: number): Place => row(yaw, -1, distance.ready);
export const footerPlace = (yaw: number): Place => row(yaw, cardsPerPage, distance.ready);
export const cardPlace = (pullRequest: PullRequest, yaw: number, index: number): Place =>
  row(yaw, index, distance[readiness(pullRequest)]);

const systemAngle = 17 * degrees;
const serviceAngle = 15.5 * degrees;
const serviceRowAngle = 13 * degrees;
const gap = 3 * degrees;

/** Systems in an arc, alternating high and low so the wires between them stay visible. */
export function systemPlace(index: number, count: number): Place {
  const height = count < 3 ? 0 : index % 2 ? -11 : 10;
  return around(((count - 1) / 2 - index) * systemAngle, height * degrees, 1.7);
}

/** Services on the left, then one column of pull requests per repo, centered together. */
export function systemLayout(serviceColumns: number, repoColumns: number) {
  const between = serviceColumns && repoColumns ? gap : 0;
  const left = (serviceColumns * serviceAngle + between + repoColumns * columnAngle) / 2;
  const reposLeft = left - serviceColumns * serviceAngle - between;
  return {
    repoYaw: (column: number) => reposLeft - (column + 0.5) * columnAngle,
    servicePlace: (column: number, index: number, rows: number): Place =>
      around(left - (column + 0.5) * serviceAngle, ((rows - 1) / 2 - index) * serviceRowAngle, 2),
  };
}

export interface Page {
  cards: PullRequest[];
  page: number;
  pages: number;
}

export function pageOf(pullRequests: PullRequest[], wanted: number): Page {
  const pages = Math.max(1, Math.ceil(pullRequests.length / cardsPerPage));
  const page = ((wanted % pages) + pages) % pages;
  const start = page * cardsPerPage;
  return { cards: byReadiness(pullRequests).slice(start, start + cardsPerPage), page, pages };
}
