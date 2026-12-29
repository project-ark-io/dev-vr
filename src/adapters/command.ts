import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export type Run = (program: string, args: string[]) => Promise<string>;

/** Runs a command-line tool that is already signed in, so this app never holds its own passwords. */
export const run: Run = async (program, args) => {
  const options = { timeout: 30_000, maxBuffer: 64 * 1024 * 1024 };
  const { stdout } = await promisify(execFile)(program, args, options);
  return stdout;
};
