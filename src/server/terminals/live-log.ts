const quietMs = 60_000;

/**
 * Records when live typing starts and stops. A line for every key would bury everything else, and
 * its timing would give away what was typed.
 */
export class LiveLog {
  readonly #note: (user: string, event: string) => void;
  readonly #typing = new Map<string, { strokes: number; timer: NodeJS.Timeout }>();

  constructor(note: (user: string, event: string) => void) {
    this.#note = note;
  }

  add(user: string, terminal: string, strokes: number): void {
    const key = JSON.stringify([user, terminal]);
    const before = this.#typing.get(key);
    clearTimeout(before?.timer);
    if (!before) this.#note(user, `started live typing in ${JSON.stringify(terminal)}`);
    const total = (before?.strokes ?? 0) + strokes;
    const timer = setTimeout(() => {
      this.#typing.delete(key);
      const event = `stopped live typing in ${JSON.stringify(terminal)} a minute ago`;
      this.#note(user, `${event}, after ${total} ${total === 1 ? 'step' : 'steps'}`);
    }, quietMs);
    timer.unref();
    this.#typing.set(key, { strokes: total, timer });
  }
}
