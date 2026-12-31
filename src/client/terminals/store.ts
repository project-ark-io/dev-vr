import type { LockReply } from '../../model/api.ts';
import type { Screen, Terminal, TerminalInput, TerminalKey } from '../../model/schema.ts';
import type { Load } from '../data/store.ts';
import { Refused, type TerminalCalls } from './calls.ts';
import { LiveTyping } from './live.ts';

export type TerminalChange = 'lock' | 'list' | 'screen' | 'draft' | 'live';
/** What is waiting to be sent. Nothing leaves the headset until it is confirmed. */
export type Draft = { text: string } | { key: TerminalKey } | null;

const closed: LockReply = { offered: false, ready: false, open: false };
const retryMs = 2000;
const collectEveryMs = 1500;

/** The lock, the open terminals and the one being watched. */
export class TerminalStore {
  lock: LockReply = closed;
  /** The number to enter on another device, while this one waits to be unlocked by it. */
  asking: string | null = null;
  list: Load<Terminal[]> = { status: 'loading' };
  screen: Load<Screen> = { status: 'loading' };
  draft: Draft = null;
  /** A problem worth showing beside the draft. */
  problem: string | null = null;

  /** A keyboard's keys going straight to the watched terminal. */
  readonly live: LiveTyping;
  readonly #calls: TerminalCalls;
  readonly #listeners = new Set<(change: TerminalChange) => void>();
  #watched: string | null = null;
  #watching = new AbortController();
  #sending = false;
  #askSecret: string | null = null;

  constructor(calls: TerminalCalls) {
    this.#calls = calls;
    this.live = new LiveTyping({
      send: (id, strokes) => calls.press(id, strokes),
      changed: () => this.#tell('live'),
      failed: (error) => {
        this.problem = 'Keys may be lost. Check the screen';
        if (isLocked(error)) void this.checkLock();
      },
    });
  }

  subscribe(listener: (change: TerminalChange) => void): void {
    this.#listeners.add(listener);
  }

  get watched(): Terminal | null {
    if (this.list.status !== 'ready') return null;
    return this.list.value.find(({ id }) => id === this.#watched) ?? null;
  }

  async checkLock(): Promise<void> {
    const wasOpen = this.lock.open;
    this.lock = await this.#calls.lock().catch(() => ({ ...this.lock, open: false }));
    if (!this.lock.open) this.#forget();
    this.#tell('lock');
    if (!this.lock.open) return;
    if (!wasOpen) this.#restart();
    await this.loadList();
  }

  /** Throws when the passkey is refused or cancelled. */
  async unlock(): Promise<void> {
    this.stopAsking();
    await this.#calls.unlock();
    await this.checkLock();
  }

  /** Waits for another device to unlock this one. False when it was stopped or took too long. */
  async ask(): Promise<boolean> {
    this.stopAsking();
    const { number, secret } = await this.#calls.ask();
    this.#askSecret = secret;
    this.asking = number;
    this.#tell('lock');
    while (this.#askSecret === secret) {
      await new Promise((resolve) => setTimeout(resolve, collectEveryMs));
      if (this.#askSecret !== secret) return false;
      const answer = await this.#calls.collect(secret).catch((error: unknown) => {
        // Anything but a refusal is a lost connection, which may come back.
        return error instanceof Refused ? null : { open: false };
      });
      if (this.#askSecret !== secret) return false;
      if (answer && !answer.open) continue;
      this.#askSecret = null;
      this.asking = null;
      await this.checkLock();
      return this.lock.open;
    }
    return false;
  }

  stopAsking(): void {
    if (!this.#askSecret) return;
    void this.#calls.stopAsking(this.#askSecret).catch(() => {});
    this.#askSecret = null;
    this.asking = null;
    this.#tell('lock');
  }

  async addPasskey(code: string): Promise<void> {
    await this.#calls.addPasskey(code);
    await this.checkLock();
  }

  async close(): Promise<void> {
    this.#watching.abort();
    await this.#calls.close().catch(() => {});
    await this.checkLock();
  }

  async loadList(): Promise<void> {
    if (!this.lock.open) return;
    const before = JSON.stringify(this.list);
    try {
      const { terminals } = await this.#calls.list();
      this.list = { status: 'ready', value: terminals };
    } catch (error) {
      if (isLocked(error)) return void this.checkLock();
      this.list = { status: 'failed' };
    }
    if (JSON.stringify(this.list) !== before) this.#tell('list');
  }

  /** Follows one terminal's screen, or none. */
  watch(id: string | null): void {
    if (id === this.#watched) return;
    this.#watched = id;
    this.draft = null;
    this.problem = null;
    this.#restart();
  }

  pause(): void {
    this.#watching.abort();
  }

  resume(): void {
    this.#restart();
  }

  prepare(draft: Draft): void {
    this.draft = draft && 'text' in draft && !draft.text ? null : draft;
    this.problem = null;
    this.#tell('draft');
  }

  /** Only for a screen that can be seen, so nobody types blind. */
  startLive(): void {
    if (!this.watched || this.screen.status !== 'ready') return;
    this.draft = null;
    this.problem = null;
    this.live.start(this.watched.id);
  }

  /** Sends what was prepared. Text can be followed by Enter in the same step. */
  async send(thenEnter = false): Promise<boolean> {
    const { draft } = this;
    const id = this.#watched;
    if (!draft || !id || this.#sending) return false;
    const input: TerminalInput =
      'text' in draft && thenEnter ? { ...draft, key: 'enter' } : { ...draft };
    this.#sending = true;
    try {
      await this.#calls.send(id, input);
      if (this.draft === draft) this.draft = null;
      this.problem = null;
      return true;
    } catch (error) {
      if (isLocked(error)) void this.checkLock();
      // A lost reply may still have been typed, so never say that it wasn't sent.
      const refused = error instanceof Refused;
      this.problem = refused ? 'Not sent' : 'Connection lost. Check the screen first';
      return false;
    } finally {
      this.#sending = false;
      this.#tell('draft');
    }
  }

  #restart(): void {
    this.#watching.abort();
    this.#watching = new AbortController();
    this.screen = { status: 'loading' };
    this.#tell('screen');
    if (this.#watched && this.lock.open) void this.#follow(this.#watched, this.#watching.signal);
  }

  async #follow(id: string, signal: AbortSignal): Promise<void> {
    let stamp: string | null = null;
    while (!signal.aborted) {
      try {
        const reply = await this.#calls.screen(id, stamp, signal);
        if (signal.aborted) return;
        if (reply.stamp === stamp) continue;
        stamp = reply.stamp;
        this.screen = { status: 'ready', value: reply.screen };
        this.#tell('screen');
      } catch (error) {
        if (signal.aborted) return;
        if (isLocked(error)) return void this.checkLock();
        stamp = null;
        this.screen = { status: 'failed' };
        this.#tell('screen');
        if (error instanceof Refused && error.status === 404) return;
        await new Promise((resolve) => setTimeout(resolve, retryMs));
      }
    }
  }

  /** Nothing from a terminal stays behind once it is locked. */
  #forget(): void {
    this.#watching.abort();
    this.list = { status: 'loading' };
    this.screen = { status: 'loading' };
    this.draft = null;
  }

  #tell(change: TerminalChange): void {
    const { id } = this.live;
    const canType = this.lock.open && this.watched?.id === id && this.screen.status === 'ready';
    if (id && !canType) this.live.stop();
    for (const listener of this.#listeners) listener(change);
  }
}

const isLocked = (error: unknown) => error instanceof Refused && error.status === 401;
