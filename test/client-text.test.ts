import { describe, expect, it } from 'vitest';
import { sampleFiles, samplePullRequest } from '../src/adapters/sample/content.ts';
import { Reader } from '../src/client/panels/reader.ts';
import { nearest } from '../src/client/space/graph.ts';
import { cardsPerPage, mapLayout, pageOf, systemLayout } from '../src/client/space/layout.ts';
import { fileLines, toRows } from '../src/client/text/rows.ts';
import { safeLine, safeLines } from '../src/client/text/safe.ts';
import { shorten, wrap } from '../src/client/text/wrap.ts';

const measure = (text: string) => text.length;

describe('text', () => {
  it('shows hidden characters instead of obeying them', () => {
    expect(safeLine('a\u202Eb\u200Bc\u0007')).toBe('a[U+202E]b[U+200B]c[U+0007]');
    expect(safeLine('\tcafé 漢字')).toBe('    café 漢字');
    expect(safeLines('one\r\ntwo\nthree')).toEqual(['one', 'two', 'three']);
  });

  it('wraps at spaces, splits long words and never loops', () => {
    expect(wrap('alpha beta gamma', 11, measure)).toEqual(['alpha beta', 'gamma']);
    expect(wrap('abcdefgh', 3, measure)).toEqual(['abc', 'def', 'gh']);
    expect(wrap('ab', 0.5, measure)).toHaveLength(2 + 1);
    expect(wrap('', 5, measure)).toEqual(['']);
  });

  it('shortens to fit', () => {
    expect(shorten('abcdef', 4, measure)).toBe('abc…');
    expect(shorten('abc', 4, measure)).toBe('abc');
  });
});

describe('diff', () => {
  it('numbers lines from the hunk and marks each kind', () => {
    const patch = '@@ -5,2 +7,2 @@\n same\n-old\n+new\n\\ No newline at end of file';
    const file = { path: 'a', change: 'modified' as const, additions: 1, deletions: 1, patch };
    expect(fileLines(file)).toEqual([
      { kind: 'hunk', text: '@@ -5,2 +7,2 @@' },
      { kind: 'same', text: 'same', before: 5, after: 7 },
      { kind: 'removed', text: 'old', before: 6 },
      { kind: 'added', text: 'new', after: 8 },
      { kind: 'hunk', text: '\\ No newline at end of file' },
    ]);
  });

  it('says so when a file has no text diff', () => {
    const file = { path: 'a', change: 'added' as const, additions: 0, deletions: 0, patch: null };
    expect(fileLines(file)[0]?.text).toMatch(/No text diff/);
  });

  it('gives wrapped rows the line they came from', () => {
    const rows = toRows([{ kind: 'same', text: 'abcdef' }], 3, measure);
    expect(rows.map(({ text, line, continued }) => [text, line, continued])).toEqual([
      ['abc', 0, false],
      ['def', 0, true],
    ]);
  });
});

describe('reader', () => {
  const pullRequest = samplePullRequest('shop', 0, 0);
  const files = sampleFiles(pullRequest);
  const detail = { pullRequest, description: '', files, checkRuns: [], comments: [] };

  it('keeps its place after closing, and when the text size changes', () => {
    const reader = new Reader();
    reader.open(detail);
    reader.select(detail, 1);
    reader.layOut(200, 20, measure);
    reader.scrollBy(1000);
    const line = reader.rows[reader.top]?.line;

    reader.open({ ...detail, pullRequest: { ...pullRequest, id: 'other' } });
    reader.layOut(200, 20, measure);
    expect(reader.top).toBe(0);

    reader.open(detail);
    reader.layOut(20, 10, measure);
    expect(reader.tab).toBe(1);
    expect(reader.rows[reader.top]?.line).toBe(line);
  });

  it('stops at both ends', () => {
    const reader = new Reader();
    reader.open(detail);
    reader.select(detail, 1);
    reader.layOut(200, 20, measure);
    reader.scrollBy(-5);
    expect(reader.top).toBe(0);
    reader.scrollBy(1_000_000);
    expect(reader.top).toBe(reader.rows.length - 20);
  });
});

describe('layout', () => {
  it('pages through every pull request once', () => {
    const all = Array.from({ length: 12 }, (_, index) => samplePullRequest('shop', 0, index));
    const seen = [0, 1].flatMap((page) => pageOf(all, page).cards.map((card) => card.id));
    expect(new Set(seen).size).toBe(12);
    expect(pageOf(all, 0).cards).toHaveLength(cardsPerPage);
    expect(pageOf(all, 2).page).toBe(0);
    expect(pageOf(all, -1).page).toBe(1);
    expect(pageOf([], 0)).toEqual({ cards: [], page: 0, pages: 1 });
  });

  it('spreads systems from left to right, with repos in rows underneath', () => {
    const [left, right] = mapLayout([6, 6]);
    expect(left?.system.x).toBeCloseTo(-(right?.system.x ?? 0));
    const rows = [0, 3, 4].map((index) => left?.repo(index).pitch ?? 0);
    expect(rows[0]).toBe(rows[1]);
    expect(rows[2]).toBeLessThan(rows[0] ?? 0);
    expect(rows[0]).toBeLessThan(left?.system.pitch ?? 0);
  });

  it('puts repos left of services, and makes room when there are many', () => {
    const { repo, service, small } = systemLayout(2, () => [1, 1]);
    expect(small).toBe(false);
    expect(repo(0).yaw).toBeGreaterThan(service(0, 0).yaw);
    expect(service(0, 0).yaw).toBeGreaterThan(service(1, 0).yaw);
    const many = systemLayout(11, () => [5, 5]);
    expect(many.small).toBe(true);
    // The ones that ship come first, so they sit next to the services.
    expect(many.repo(10).yaw).toBeGreaterThan(many.repo(0).yaw);
    expect(systemLayout(0, () => [1]).service(0, 0).yaw).toBeCloseTo(0);
  });

  it('moves the focus to what is straight ahead, and stops at the edge', () => {
    const at = (yaw: number, pitch: number) => ({ place: { yaw, pitch } });
    const [middle, right, corner] = [at(0, 0), at(-0.4, 0), at(-0.3, 0.3)];
    const all = [middle, right, corner];
    expect(nearest(all, middle, { columns: 1, rows: 0 })).toBe(right);
    expect(nearest(all, right, { columns: 1, rows: 0 })).toBeNull();
    expect(nearest(all, right, { columns: 0, rows: -1 })).toBe(corner);
  });
});
