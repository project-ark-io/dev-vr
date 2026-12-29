import type { WorkspaceStore } from './store.ts';

/** Traffic changes by the minute. Pull requests and shipping use a code host's hourly allowance. */
export const every = { services: 2 * 60_000, code: 5 * 60_000 };

/** Says what to read again now. Waits while a pull request is open, so reading is never disturbed. */
export class Refresher {
  readonly #store: WorkspaceStore;
  readonly #last = { services: 0, code: 0 };

  constructor(store: WorkspaceStore, now: number) {
    this.#store = store;
    this.#last = { services: now, code: now };
  }

  async tick(now: number): Promise<void> {
    if (this.#store.open) return;
    const due = (part: keyof typeof every) => now - this.#last[part] >= every[part];
    const work: Promise<void>[] = [];
    if (due('services')) {
      this.#last.services = now;
      work.push(this.#store.refreshServices());
    }
    if (due('code')) {
      this.#last.code = now;
      work.push(this.#store.refreshCode());
    }
    await Promise.all(work);
  }
}
