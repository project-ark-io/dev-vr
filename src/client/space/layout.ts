import { byReadiness, readiness, type Readiness } from '../data/readiness.ts';
import type { PullRequest } from '../../model/schema.ts';

export const eyeHeight = 1.5;
export const cardsPerPage = 7;

const degrees = Math.PI / 180;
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

/** Angles each node takes up. */
const full = { across: 15.5 * degrees, down: 14 * degrees, away: 1.9 };
const small = { across: 12.5 * degrees, down: 10.6 * degrees, away: 1.75 };
const gap = 4 * degrees;
const reposAcross = 4;

const systemWidth = (repos: number) =>
  Math.max(20 * degrees, Math.min(repos, reposAcross) * small.across) + gap;

/** Each system with its repos in rows underneath, side by side around the viewer. */
export function mapLayout(repoCounts: number[]) {
  const widths = repoCounts.map(systemWidth);
  let left = widths.reduce((sum, width) => sum + width, 0) / 2;
  return repoCounts.map((count, at) => {
    const width = widths[at] ?? 0;
    const center = left - width / 2;
    left -= width;
    return {
      system: around(center, 14 * degrees, 1.75),
      repo: (index: number): Place => {
        const row = Math.floor(index / reposAcross);
        const inRow = Math.min(reposAcross, count - row * reposAcross);
        const column = (index % reposAcross) - (inRow - 1) / 2;
        return around(center - column * small.across, -4 * degrees - row * small.down, small.away);
      },
    };
  });
}

/** To the right of every system, so adding terminals never moves the systems. */
export function terminalsPlace(repoCounts: number[]): Place {
  const total = repoCounts.reduce((sum, count) => sum + systemWidth(count), 0);
  return around(-(total / 2 + 9 * degrees), 14 * degrees, 1.75);
}

/** Rows of four, centered. */
export function gridPlace(index: number, count: number): Place {
  const across = 4;
  const row = Math.floor(index / across);
  const inRow = Math.min(across, count - row * across);
  const column = (index % across) - (inRow - 1) / 2;
  return around(-column * full.across, 8 * degrees - row * full.down, full.away);
}

/** Repos in columns on the left, then services in columns, centered together. */
export function systemLayout(repos: number, columnsFor: (rows: number) => number[]) {
  const roomy = { ...full, rows: 4 };
  const crowded = repos > roomy.rows || columnsFor(roomy.rows).length > 3;
  const size = crowded ? { ...small, rows: 5 } : roomy;
  const { across, down, away, rows } = size;
  const services = columnsFor(rows);
  const repoColumns = Math.ceil(repos / rows);
  const between = repos && services.length ? across * 0.7 : 0;
  const left = ((repoColumns + services.length) * across + between) / 2;
  const at = (start: number, column: number, row: number, count: number) =>
    around(start - (column + 0.5) * across, ((count - 1) / 2 - row) * down - 2 * degrees, away);
  return {
    small: crowded,
    rows,
    /** The first repos sit next to the services, since those are the ones that ship. */
    repo: (index: number): Place => {
      const fromRight = Math.floor(index / rows);
      const count = Math.min(rows, repos - fromRight * rows);
      return at(left, repoColumns - 1 - fromRight, index % rows, count);
    },
    service: (column: number, row: number): Place =>
      at(left - repoColumns * across - between, column, row, services[column] ?? 1),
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
