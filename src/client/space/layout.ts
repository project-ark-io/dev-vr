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

/** Rows are spaced by viewing angle, so a near card never hides a far one. */
export function place(column: number, columns: number, row: number, away: number): Place {
  const yaw = -(column - (columns - 1) / 2) * columnAngle;
  const pitch = topAngle - row * rowAngle;
  const flat = Math.cos(pitch) * away;
  return {
    x: -Math.sin(yaw) * flat,
    y: eyeHeight + Math.sin(pitch) * away,
    z: -Math.cos(yaw) * flat,
    yaw,
    pitch,
  };
}

export const headerPlace = (column: number, columns: number): Place =>
  place(column, columns, -1, distance.ready);
export const footerPlace = (column: number, columns: number): Place =>
  place(column, columns, cardsPerPage, distance.ready);
export const cardPlace = (
  pullRequest: PullRequest,
  { column, columns, row }: { column: number; columns: number; row: number },
): Place => place(column, columns, row, distance[readiness(pullRequest)]);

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
