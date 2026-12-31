import { mostStrokes, type Stroke } from '../../model/schema.ts';

const longestText = 1000;

export interface LiveParts {
  send: (id: string, strokes: Stroke[]) => Promise<void>;
  changed: () => void;
  failed: (error: unknown) => void;
}

/**
 * Sends each key as it is pressed. Only one request is on its way at a time, so keys can't overtake
 * each other; whatever is pressed meanwhile goes together in the next one.
 */
export class LiveTyping {
  readonly #parts: LiveParts;
  #id: string | null = null;
  #waiting: Stroke[] = [];
  #sending = false;

  constructor(parts: LiveParts) {
    this.#parts = parts;
  }

  /** The terminal that is getting every key, if any. */
  get id(): string | null {
    return this.#id;
  }

  start(id: string): void {
    this.#waiting = [];
    this.#id = id;
    this.#parts.changed();
  }

  /** Keys that haven't left yet are still sent, unless something went wrong. */
  stop(): void {
    if (!this.#id) return;
    this.#id = null;
    this.#parts.changed();
  }

  press(stroke: Stroke): void {
    if (!this.#id) return;
    const last = this.#waiting.at(-1);
    if (last && 'text' in last && 'text' in stroke && last.text.length < longestText) {
      this.#waiting[this.#waiting.length - 1] = { text: last.text + stroke.text };
    } else this.#waiting.push(stroke);
    if (!this.#sending) void this.#flush(this.#id);
  }

  async #flush(id: string): Promise<void> {
    this.#sending = true;
    try {
      while (this.#waiting.length > 0 && (this.#id === id || this.#id === null)) {
        await this.#parts.send(id, this.#waiting.splice(0, mostStrokes));
      }
    } catch (error) {
      // Never tried again: the keys may have arrived, and later ones could mean something else now.
      this.#waiting = [];
      this.#id = null;
      this.#parts.failed(error);
      this.#parts.changed();
    } finally {
      this.#sending = false;
      // Another terminal may have been chosen while the last keys were on their way.
      if (this.#id && this.#waiting.length > 0) void this.#flush(this.#id);
    }
  }
}
