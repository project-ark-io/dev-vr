import { describe, expect, it } from 'vitest';
import { repoCare, serviceCare, type Care } from '../src/client/data/care.ts';
import { growPlant, mostParts, type PlantKind } from '../src/client/space/plants.ts';
import type { DeploysReply, PullRequestsReply } from '../src/model/api.ts';
import type { Load } from '../src/client/data/store.ts';
import { samplePullRequest } from '../src/adapters/sample/content.ts';

const now = Date.UTC(2026, 5, 30);
const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();

function care(waiting: (number | null)[], untouched: number[] | 'failed' = []): Care {
  const deploys: Load<DeploysReply> = {
    status: 'ready',
    value: {
      workspaceId: 'one',
      deploys: waiting.map((count, index) => ({
        repoId: 'a',
        serviceId: `s${index}`,
        commit: 'abcdef0',
        finishedAt: null,
        waiting: count,
      })),
    },
  };
  const pulls: Load<PullRequestsReply> =
    untouched === 'failed'
      ? { status: 'failed' }
      : {
          status: 'ready',
          value: {
            workspaceId: 'one',
            truncated: false,
            pullRequests: untouched.map((days, index) => ({
              ...samplePullRequest('a', 0, index),
              updatedAt: daysAgo(days),
            })),
          },
        };
  return repoCare({ id: 'a' }, { deploys, pullRequests: new Map([['a', pulls]]) }, now);
}

describe('care', () => {
  it('gets worse as commits wait to ship', () => {
    expect([0, 4, 5, 19, 20].map((count) => care([count]))).toEqual([
      'thriving',
      'thriving',
      'wilting',
      'wilting',
      'rotting',
    ]);
    expect(care([0, 25])).toBe('rotting');
  });

  it('gets worse as pull requests are left alone', () => {
    expect([13, 14, 41, 42].map((days) => care([], [1, days]))).toEqual([
      'thriving',
      'wilting',
      'wilting',
      'rotting',
    ]);
  });

  it('never shows what it could not find out as thriving', () => {
    expect(care([null])).toBe('dormant');
    expect(care([0], 'failed')).toBe('dormant');
    expect(care([30], 'failed')).toBe('rotting');
    const loading = { deploys: { status: 'loading' }, pullRequests: new Map() } as const;
    expect(repoCare({ id: 'a' }, loading, now)).toBe('dormant');
    expect(serviceCare({ health: 'unknown', activity: null })).toBe('dormant');
  });
});

describe('plants', () => {
  const kinds: PlantKind[] = [
    ...(['system', 'repo', 'terminal', 'compute', 'function'] as const),
    ...(['database', 'queue', 'storage', 'website', 'other'] as const),
  ];
  const cares: Care[] = ['thriving', 'dormant', 'wilting', 'rotting'];
  const size = (kind: PlantKind, above: Care[], below: Care[] = above) => {
    const geometry = growPlant(kind, { above, below });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox ?? {};
    if (!min || !max) throw new Error('Nothing grew');
    return { min, max, corners: geometry.getAttribute('position').count };
  };

  it('fit between their neighbors, and droop when neglected', () => {
    for (const kind of kinds) {
      for (const state of cares) {
        const { min, max } = size(kind, [state, state, state]);
        for (const edge of [min.x, min.y, min.z, max.x, max.y, max.z]) {
          expect(Math.abs(edge), `${kind} ${state}`).toBeLessThan(0.175);
        }
      }
      if (kind === 'terminal') continue;
      expect(size(kind, ['rotting']).max.y, kind).toBeLessThan(size(kind, ['thriving']).max.y);
    }
  });

  it('grow a branch for each service and a root for each repo, up to a limit', () => {
    const fine = (count: number) => Array<Care>(count).fill('thriving');
    const corners = (above: number, below: number) =>
      size('system', fine(above), fine(below)).corners;
    expect(corners(3, 2)).toBeGreaterThan(corners(2, 2));
    expect(corners(2, 3)).toBeGreaterThan(corners(2, 2));
    expect(corners(40, 40)).toBe(corners(mostParts, mostParts));
    expect(corners(0, 0)).toBeGreaterThan(0);
  });
});
