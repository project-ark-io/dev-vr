import type { ChangedFile, PullRequestDetail } from '../../model/schema.ts';
import { safeLine, safeLines } from './safe.ts';
import { wrap, type Measure } from './wrap.ts';

export type RowKind = 'text' | 'heading' | 'added' | 'removed' | 'same' | 'hunk';

export interface Line {
  kind: RowKind;
  text: string;
  /** Line numbers before and after the change, for code. */
  before?: number;
  after?: number;
}

export interface Row extends Line {
  /** Index of the unwrapped line, used to keep the reader's place when the text size changes. */
  line: number;
  continued: boolean;
}

export function overviewLines({ description, checkRuns, comments }: PullRequestDetail): Line[] {
  const heading = (text: string): Line => ({ kind: 'heading', text });
  const paragraph = (text: string): Line[] =>
    safeLines(text).map((line) => ({ kind: 'text', text: line }));
  return [
    heading('Description'),
    ...paragraph(description.trim() || 'No description.'),
    ...paragraph(''),
    heading('Checks'),
    ...(checkRuns.length ? [] : paragraph('No checks.')),
    ...checkRuns.flatMap(({ name, state }) => paragraph(`${name}: ${state}`)),
    ...paragraph(''),
    heading('Comments'),
    ...(comments.length ? [] : paragraph('No comments.')),
    ...comments.flatMap(({ author, body, path }) =>
      paragraph(`${author}${path ? ` on ${path}` : ''}: ${body}`),
    ),
  ];
}

export function fileLines(file: ChangedFile): Line[] {
  if (file.patch === null) {
    return [{ kind: 'text', text: 'No text diff for this file. It may be binary or too large.' }];
  }
  let before = 0;
  let after = 0;
  return file.patch.split(/\r?\n/).map((raw): Line => {
    const start = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (start) {
      before = Number(start[1]);
      after = Number(start[2]);
      return { kind: 'hunk', text: safeLine(raw) };
    }
    const text = safeLine(raw.slice(1));
    if (raw.startsWith('+')) return { kind: 'added', text, after: after++ };
    if (raw.startsWith('-')) return { kind: 'removed', text, before: before++ };
    if (raw.startsWith('\\')) return { kind: 'hunk', text: safeLine(raw) };
    return { kind: 'same', text, before: before++, after: after++ };
  });
}

export function toRows(lines: Line[], width: number, measure: Measure): Row[] {
  return lines.flatMap((line, index) =>
    wrap(line.text, width, measure).map((text, part) => ({
      ...line,
      text,
      line: index,
      continued: part > 0,
    })),
  );
}
