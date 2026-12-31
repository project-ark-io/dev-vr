import { basename } from 'node:path';
import { z } from 'zod';
import type { TerminalAdapter } from '../../model/adapters.ts';
import type { Screen, Stroke, Terminal, TerminalInput, TerminalKey } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';
import { run, type Run } from '../command.ts';
import { readLines } from './colors.ts';
import { keyName } from './keys.ts';

const settingsSchema = z.strictObject({
  /** A separate tmux server's name. Leave out for the usual one. */
  socket: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
});

const keyNames: Record<TerminalKey, string> = {
  enter: 'Enter',
  escape: 'Escape',
  tab: 'Tab',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  backspace: 'BSpace',
  interrupt: 'C-c',
};

const separator = '\t';
const listFormat = [
  '#{pane_id}',
  '#{session_name}:#{window_index}.#{pane_index}',
  '#{pane_current_command}',
  '#{pane_current_path}',
].join(separator);
const sizeFormat = '#{pane_width} #{pane_height} #{cursor_x} #{cursor_y} #{cursor_flag}';

/**
 * Reads panes with capture-pane instead of attaching, so looking never resizes, detaches or closes
 * anything. Only fixed tmux commands are run, and never through a shell.
 */
export class Tmux implements TerminalAdapter {
  readonly #run: Run;
  readonly #server: string[];

  constructor(socket: string | undefined, runCommand: Run = run) {
    this.#run = runCommand;
    this.#server = socket ? ['-L', socket] : [];
  }

  static fromSettings(settings: unknown): Tmux {
    return new Tmux(parseSettings(settingsSchema, settings, 'The tmux settings').socket);
  }

  async listTerminals(): Promise<Terminal[]> {
    const text = await this.#tmux('list-panes', '-a', '-F', listFormat).catch((error: unknown) => {
      if (isGone(error)) return '';
      throw error;
    });
    const panes = text.split('\n').filter(Boolean);
    return Promise.all(
      panes.map(async (line) => {
        const [id = '', name = '', program = '', ...rest] = line.split(separator);
        const folder = rest.join(separator);
        return { id, name, program, folder: folder.slice(-500), ...(await this.#source(folder)) };
      }),
    );
  }

  async readScreen(id: string): Promise<Screen | null> {
    const target = paneId(id);
    if (!target) return null;
    try {
      const size = await this.#tmux('display-message', '-p', '-t', target, sizeFormat);
      const [columns = 0, rows = 0, column = 0, row = 0, shown = 0] = size.split(' ').map(Number);
      // tmux answers an unknown pane with empty values instead of an error.
      if (!columns || !rows) return null;
      const text = await this.#tmux('capture-pane', '-p', '-e', '-t', target);
      const lines = readLines(text.replace(/\n$/, '')).slice(0, rows);
      return { columns, rows, lines, cursor: shown ? { column, row } : null };
    } catch (error) {
      if (isGone(error)) return null;
      throw error;
    }
  }

  async send(id: string, { text, key }: TerminalInput): Promise<boolean> {
    return this.#type(id, [...(text ? [literal(text)] : []), ...(key ? [[keyNames[key]]] : [])]);
  }

  async press(id: string, strokes: Stroke[]): Promise<boolean> {
    const keys = strokes.map((stroke) =>
      'text' in stroke ? literal(stroke.text) : [keyName(stroke)],
    );
    return this.#type(id, keys);
  }

  async #type(id: string, keys: string[][]): Promise<boolean> {
    const target = paneId(id);
    if (!target) return false;
    try {
      const scrolled = await this.#tmux('display-message', '-p', '-t', target, '#{pane_in_mode}');
      if (!scrolled.trim()) return false;
      // While someone is scrolling back, keys would go to the scrolling and not to the program.
      if (scrolled.trim() !== '0') await this.#tmux('send-keys', '-t', target, '-X', 'cancel');
      for (const key of keys) await this.#tmux('send-keys', '-t', target, ...key);
      return true;
    } catch (error) {
      if (isGone(error)) return false;
      throw error;
    }
  }

  #tmux(...args: string[]): Promise<string> {
    return this.#run('tmux', ['-u', ...this.#server, ...args]);
  }

  async #source(folder: string): Promise<Pick<Terminal, 'repo' | 'branch'>> {
    const git = (...args: string[]) =>
      this.#run('git', ['-C', folder, ...args]).then(
        (text) => text.trim().slice(0, 500) || null,
        () => null,
      );
    const [address, branch] = await Promise.all([
      git('remote', 'get-url', 'origin'),
      git('branch', '--show-current'),
    ]);
    // Only the last part: an address can hold a password.
    return { repo: address && basename(address, '.git'), branch };
  }
}

/** tmux reads a final ";" as its own separator, even in literal text. */
const literal = (text: string) => ['-l', '--', text.replace(/;$/, '\\;')];

const paneId = (id: string) => (/^%\d{1,9}$/.test(id) ? id : null);

function isGone(error: unknown): boolean {
  const { stderr = '' } = error as { stderr?: string };
  return /can't find|no server running|error connecting/.test(stderr);
}
