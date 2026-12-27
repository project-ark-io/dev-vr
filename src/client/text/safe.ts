/**
 * Hidden characters can reorder or disguise code, so show them as visible codes. Covers control
 * characters, zero-width characters and direction marks. Tabs become spaces first.
 */
const hidden = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;

export function safeLine(text: string): string {
  return text.replaceAll('\t', '    ').replace(hidden, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return `[U+${code.toString(16).toUpperCase().padStart(4, '0')}]`;
  });
}

export function safeLines(text: string): string[] {
  return text.split(/\r\n|\n|\r/).map(safeLine);
}
