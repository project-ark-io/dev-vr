import { describe, expect, it } from 'vitest';
import { sampleFiles, samplePullRequest } from '../src/adapters/sample/content.ts';
import { Reader } from '../src/client/panels/reader.ts';
import { cardsPerPage, pageOf, systemLayout, systemPlace } from '../src/client/space/layout.ts';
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

  it('spreads systems evenly from left to right', () => {
    expect(systemPlace(0, 3).x).toBeLessThan(0);
    expect(systemPlace(1, 3).x).toBeCloseTo(0);
    expect(systemPlace(2, 3).x).toBeCloseTo(-systemPlace(0, 3).x);
  });

  it('puts services left of pull requests, centered together', () => {
    const { servicePlace, repoYaw } = systemLayout(2, 1);
    expect(servicePlace(0, 0, 1).yaw).toBeGreaterThan(servicePlace(1, 0, 1).yaw);
    expect(servicePlace(1, 0, 1).yaw).toBeGreaterThan(repoYaw(0));
    expect(systemLayout(0, 1).repoYaw(0)).toBeCloseTo(0);
    expect(systemLayout(1, 0).servicePlace(0, 0, 1).yaw).toBeCloseTo(0);
  });
});
