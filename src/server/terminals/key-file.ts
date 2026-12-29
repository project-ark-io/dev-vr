import { createHash, randomInt } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const passkeySchema = z.strictObject({
  id: z.string().min(1),
  publicKey: z.string().min(1),
  counter: z.number().int().nonnegative(),
  user: z.string().min(1),
  /** The one address this passkey works at. */
  host: z.string().min(1),
  createdAt: z.iso.datetime(),
});
const fileSchema = z.strictObject({
  passkeys: z.array(passkeySchema),
  /** A one-time code that lets someone add a passkey. Only its hash is kept. */
  setup: z
    .strictObject({ hash: z.string(), expiresAt: z.number(), triesLeft: z.number().int() })
    .nullable(),
});
export type Passkey = z.infer<typeof passkeySchema>;
type Contents = z.infer<typeof fileSchema>;

const codeLetters = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const codeLength = 10;
const codeMs = 10 * 60_000;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const tidy = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const defaultKeyFolder = () =>
  process.env['DEV_VR_KEYS'] ??
  join(process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config'), 'dev-vr');

/**
 * Who may open the terminals. It is read again every time, so removing a passkey on this computer
 * takes effect at once. A damaged file throws, which keeps everything locked.
 */
export class KeyFile {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  get passkeys(): Passkey[] {
    return this.#read().passkeys;
  }

  /** Makes a new one-time code. Any earlier code stops working. */
  newCode(now = Date.now()): string {
    const letters = Array.from({ length: codeLength }, () => codeLetters[randomInt(30)]);
    const code = letters.join('');
    const setup = { hash: hash(code), expiresAt: now + codeMs, triesLeft: 5 };
    this.#write({ ...this.#read(), setup });
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  }

  /** A wrong code uses up a try. The right one still works until a passkey is added with it. */
  checkCode(code: string, now = Date.now()): boolean {
    const contents = this.#read();
    const { setup } = contents;
    if (!setup) return false;
    if (now > setup.expiresAt || setup.triesLeft < 1) {
      this.#write({ ...contents, setup: null });
      return false;
    }
    if (hash(tidy(code)) === setup.hash) return true;
    this.#write({ ...contents, setup: { ...setup, triesLeft: setup.triesLeft - 1 } });
    return false;
  }

  /** Adds the passkey and uses up the code. */
  add(passkey: Passkey): void {
    this.#write({ passkeys: [...this.passkeys, passkey], setup: null });
  }

  remove(id: string): boolean {
    const contents = this.#read();
    const passkeys = contents.passkeys.filter((passkey) => passkey.id !== id);
    this.#write({ ...contents, passkeys });
    return passkeys.length < contents.passkeys.length;
  }

  setCounter(id: string, counter: number): void {
    const contents = this.#read();
    const passkeys = contents.passkeys.map((key) => (key.id === id ? { ...key, counter } : key));
    this.#write({ ...contents, passkeys });
  }

  /** Notes what happened, never what was typed or shown. */
  note(user: string, event: string): void {
    const line = `${new Date().toISOString()} ${JSON.stringify(user)} ${event}\n`;
    this.#makeFolder();
    appendFileSync(join(this.#folder, 'activity.log'), line, { mode: 0o600 });
  }

  #read(): Contents {
    let text: string;
    try {
      text = readFileSync(join(this.#folder, 'passkeys.json'), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return { passkeys: [], setup: null };
    }
    return fileSchema.parse(JSON.parse(text));
  }

  #write(contents: Contents): void {
    this.#makeFolder();
    const file = join(this.#folder, 'passkeys.json');
    writeFileSync(`${file}.new`, `${JSON.stringify(contents, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${file}.new`, file);
  }

  #makeFolder(): void {
    mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
  }
}
