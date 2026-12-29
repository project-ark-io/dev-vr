import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigError } from '../src/workspace/config.ts';

/** Untracked list of private workspace folders on this computer, one per line. */
const listFile = '.private-workspaces';
/** Shorter config values, such as "prod", are too common to block. */
const shortestConfigName = 6;

async function readLines(file: string): Promise<string[]> {
  const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

/** Refuses to open a private workspace until pushes from this checkout are checked for its names. */
export async function protectWorkspace(root: string, folder: string): Promise<void> {
  if (hooksPath(root) !== '.githooks') {
    throw new ConfigError(
      'Run "npm run setup" first, so private names cannot be pushed by mistake.',
    );
  }
  const folders = await readLines(join(root, listFile));
  if (folders.includes(folder)) return;
  await writeFile(join(root, listFile), [...folders, folder, ''].join('\n'), { mode: 0o600 });
}

function hooksPath(root: string): string {
  try {
    const args = ['config', '--get', 'core.hooksPath'];
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

export async function readPrivateNames(root: string): Promise<string[]> {
  const folders = await readLines(join(root, listFile));
  const names = await Promise.all(folders.map(namesInWorkspace));
  return [...new Set(names.flat())];
}

/**
 * Names come from workspace.json and from an optional private-names.txt beside it. A repo can be
 * called something as ordinary as "functions", so common-words.txt can excuse single plain words
 * found in workspace.json. It never excuses anything in private-names.txt.
 */
async function namesInWorkspace(folder: string): Promise<string[]> {
  const listed = await readLines(join(folder, 'private-names.txt'));
  const config = (await readLines(join(folder, 'workspace.json'))).join('\n');
  if (!config && listed.length === 0) {
    throw new Error(
      `No private names found for a workspace in ${listFile}. Fix or remove its line.`,
    );
  }
  const common = await readLines(join(folder, 'common-words.txt'));
  const odd = common.find((word) => !/^[a-z]+$/i.test(word));
  if (odd) throw new Error('common-words.txt can only list single words made of letters.');
  const excused = new Set(common.map((word) => word.toLowerCase()));
  const found = config ? configNames(JSON.parse(config)) : [];
  return [...listed, ...found.filter((name) => !excused.has(name.toLowerCase()))];
}

/** An adapter's name and its resource types are this app's own words, so they are not private. */
const publicKeys = ['adapter', 'type'];

export function configNames(value: unknown, key = ''): string[] {
  if (typeof value === 'string') {
    return !publicKeys.includes(key) && value.length >= shortestConfigName ? [value] : [];
  }
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([childKey, child]) => configNames(child, childKey));
}

/** Matches whole names only, so a private "atlas" does not block the word "atlases". */
export function findPrivateNames(text: string, names: string[]): string[] {
  return names.filter((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text);
  });
}
