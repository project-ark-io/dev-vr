export type Measure = (text: string) => number;

/** Splits a line to fit, at spaces where it can. Always moves forward, even for one wide letter. */
export function wrap(text: string, width: number, measure: Measure): string[] {
  const parts: string[] = [];
  let rest = text;
  while (measure(rest) > width) {
    const fits = longestFit(rest, width, measure);
    const space = rest.lastIndexOf(' ', fits);
    const cut = space > fits / 2 ? space + 1 : fits;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut);
  }
  return [...parts, rest];
}

export function shorten(text: string, width: number, measure: Measure): string {
  if (measure(text) <= width) return text;
  const fits = longestFit(text, width - measure('…'), measure);
  return `${text.slice(0, fits).trimEnd()}…`;
}

function longestFit(text: string, width: number, measure: Measure): number {
  let low = 1;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(text.slice(0, middle)) <= width) low = middle;
    else high = middle - 1;
  }
  return low;
}
