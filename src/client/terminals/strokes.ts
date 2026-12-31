import type { NamedKey, Stroke } from '../../model/schema.ts';

const named: Record<string, NamedKey> = {
  Enter: 'enter',
  Escape: 'escape',
  Tab: 'tab',
  Backspace: 'backspace',
  Delete: 'delete',
  Insert: 'insert',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end',
  PageUp: 'page-up',
  PageDown: 'page-down',
};

export type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'getModifierState'
>;

export const stopKeys = 'Ctrl+Shift+Enter';
export const isStop = ({ key, ctrlKey, shiftKey }: KeyPress) =>
  key === 'Enter' && ctrlKey && shiftKey;

/** What a key press means in a terminal, or null when it is the browser's to handle. */
export function strokeOf(event: KeyPress): Stroke | null {
  const { key, code, ctrlKey, altKey, shiftKey, metaKey } = event;
  // Command, and pasting where that is Ctrl+Shift+V.
  if (metaKey || (ctrlKey && shiftKey && code === 'KeyV')) return null;
  const press =
    named[key] ?? (/^F([1-9]|1[0-2])$/.test(key) ? (key.toLowerCase() as NamedKey) : null);
  const held = [
    ...(ctrlKey ? (['ctrl'] as const) : []),
    ...(altKey ? (['alt'] as const) : []),
    ...(shiftKey ? (['shift'] as const) : []),
  ];
  if (press) return { press, held };
  // Shift on its own, an accent waiting for its letter, and the like.
  if ([...key].length !== 1) return null;
  if ((!ctrlKey && !altKey) || event.getModifierState('AltGraph')) return { text: key };
  // On a Mac, Option changes the letter, so the key itself says which one it was.
  const [, letter] = /^(?:Key|Digit)(.)$/.exec(code) ?? [];
  const plain = altKey && letter && !/^[\x20-\x7e]$/.test(key) ? letter.toLowerCase() : key;
  if (!/^[\x20-\x7e]$/.test(plain)) return { text: key };
  const isUpper = shiftKey && !ctrlKey;
  return {
    press: isUpper ? plain.toUpperCase() : plain.toLowerCase(),
    held: held.filter((name) => name !== 'shift'),
  };
}

/** Text to paste, or null when it isn't one line. Each extra line could run as a command. */
export function pasteable(text: string): string | null {
  const line = text.replace(/\r?\n$/, '');
  return line && line.length <= 4000 && !/[\p{Cc}\u2028\u2029]/u.test(line) ? line : null;
}

interface Listeners {
  /** Read for every key, so nothing is caught once live typing has stopped. */
  active: () => boolean;
  press: (stroke: Stroke) => void;
  stop: () => void;
  refusePaste: () => void;
}

/** Catches keys before anything else on the page, wherever the focus is. */
export function connectLiveKeys({ active, press, stop, refusePaste }: Listeners): void {
  let down = '';
  const take = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  addEventListener(
    'keydown',
    (event) => {
      // The key that started live typing may still be held down, and must not repeat into it.
      const isOld = event.repeat && event.code !== down;
      if (!active()) return;
      if (isOld) return take(event);
      if (event.isComposing) return;
      if (isStop(event)) {
        take(event);
        return stop();
      }
      const stroke = strokeOf(event);
      if (!stroke) return;
      down = event.code;
      take(event);
      press(stroke);
    },
    { capture: true },
  );
  addEventListener(
    'keyup',
    (event) => {
      if (event.code === down) down = '';
      // A button that has the focus would be pressed when Space is let go.
      if (active()) take(event);
    },
    { capture: true },
  );
  addEventListener(
    'paste',
    (event) => {
      if (!active()) return;
      take(event);
      const text = pasteable(event.clipboardData?.getData('text/plain') ?? '');
      if (text) press({ text });
      else refusePaste();
    },
    { capture: true },
  );
}
