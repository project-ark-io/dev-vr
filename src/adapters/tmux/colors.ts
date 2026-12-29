import type { Span } from '../../model/schema.ts';

type Style = Pick<Span, 'ink' | 'paper'> & { inverse: boolean };

const plain: Style = { ink: null, paper: null, inverse: false };
const defaultInk = '#ffeccb';
const defaultPaper = '#17110a';
const basic = [
  ...['#5c5148', '#ff8f7a', '#5dff9b', '#ffe45c', '#8fb4ff', '#f0a6ff', '#6fd6ff', '#ffeccb'],
  ...['#a08c74', '#ffb3a4', '#9dffc2', '#fff0a0', '#b9d0ff', '#f7ccff', '#aee8ff', '#ffffff'],
];

const hex = (...parts: number[]) =>
  `#${parts.map((part) => (part & 255).toString(16).padStart(2, '0')).join('')}`;

/** The standard 256 colors: 16 basic, a 6×6×6 cube, then 24 greys. */
function indexed(index: number): string | null {
  if (index < 16) return basic[index] ?? null;
  if (index > 255) return null;
  if (index >= 232) return hex(...Array<number>(3).fill(8 + (index - 232) * 10));
  const at = index - 16;
  const level = (step: number) => (step ? 55 + step * 40 : 0);
  return hex(level(Math.floor(at / 36)), level(Math.floor(at / 6) % 6), level(at % 6));
}

function restyle(style: Style, codes: number[]): Style {
  let next = { ...style };
  for (let at = 0; at < codes.length; at++) {
    const code = codes[at] ?? 0;
    if (code === 0) next = { ...plain };
    else if (code === 7) next.inverse = true;
    else if (code === 27) next.inverse = false;
    else if (code === 39) next.ink = null;
    else if (code === 49) next.paper = null;
    else if (code >= 30 && code <= 37) next.ink = basic[code - 30] ?? null;
    else if (code >= 90 && code <= 97) next.ink = basic[code - 82] ?? null;
    else if (code >= 40 && code <= 47) next.paper = basic[code - 40] ?? null;
    else if (code >= 100 && code <= 107) next.paper = basic[code - 92] ?? null;
    else if (code === 38 || code === 48 || code === 58) {
      const rgb = codes[at + 1] === 2;
      const color = rgb
        ? hex(codes[at + 2] ?? 0, codes[at + 3] ?? 0, codes[at + 4] ?? 0)
        : indexed(codes[at + 2] ?? 0);
      if (code === 38) next.ink = color;
      if (code === 48) next.paper = color;
      at += rgb ? 4 : 2;
    }
  }
  return next;
}

/** Style codes are read. Every other escape sequence and control character is dropped. */
const pieces =
  // eslint-disable-next-line no-control-regex
  /\x1b\[([0-9;:]*)m|\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b.|\p{Cc}/gu;

/** Turns captured terminal text into lines of plain text with colors. */
export function readLines(captured: string): Span[][] {
  let style = plain;
  return captured.split('\n').map((line) => {
    const spans: Span[] = [];
    const add = (text: string) => {
      if (!text) return;
      const { ink, paper, inverse } = style;
      const flipped = { ink: paper ?? defaultPaper, paper: ink ?? defaultInk };
      spans.push({ text, ...(inverse ? flipped : { ink, paper }) });
    };
    let from = 0;
    for (const match of line.matchAll(pieces)) {
      add(line.slice(from, match.index));
      from = match.index + match[0].length;
      const codes = match[1];
      if (codes !== undefined) style = restyle(style, codes.split(/[;:]/).map(Number));
    }
    add(line.slice(from));
    return spans;
  });
}
