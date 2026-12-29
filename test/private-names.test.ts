import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  configNames,
  findPrivateNames,
  protectWorkspace,
  readPrivateNames,
} from '../scripts/private-names.ts';

let folder: string;
let repo: string;
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dev-vr-'));
  repo = join(folder, 'repo');
  mkdirSync(join(folder, 'private'));
  mkdirSync(repo);
  for (const part of ['scripts', '.githooks', 'src/workspace', 'src/model', 'package.json']) {
    cpSync(part, join(repo, part), { recursive: true });
  }
  symlinkSync(resolve('node_modules'), join(repo, 'node_modules'));
  writeFileSync(join(repo, '.gitignore'), 'node_modules\n.private-workspaces\n');
  writeFileSync(join(folder, 'private/private-names.txt'), '# Names\nzebra-ledger\nother-secret\n');
  execFileSync('git', ['init', '-q', '--bare', join(folder, 'remote.git')]);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'core.hooksPath', '.githooks');
  git('remote', 'add', 'origin', join(folder, 'remote.git'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function commit(text: string): void {
  writeFileSync(join(repo, 'note.md'), text);
  git('add', '-A');
  git('commit', '-qm', 'Change');
}
const push = () => spawnSync('git', ['push', 'origin', 'main'], { cwd: repo, encoding: 'utf8' });

it('blocks a private name even when a later commit removed it, without printing the rest', async () => {
  await protectWorkspace(repo, join(folder, 'private'));
  commit('Uses Zebra-Ledger');
  commit('Nothing private');
  const result = push();
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('zebra-ledger');
  expect(result.stderr).not.toContain('other-secret');
});

it('allows a clean push', async () => {
  await protectWorkspace(repo, join(folder, 'private'));
  commit('Nothing private');
  expect(push().status).toBe(0);
});

it('blocks the push when a listed workspace can no longer be read', async () => {
  await protectWorkspace(repo, join(folder, 'private'));
  rmSync(join(folder, 'private'), { recursive: true });
  commit('Nothing private');
  expect(push().status).not.toBe(0);
});

it('refuses to open a private workspace until the push check is on', async () => {
  git('config', '--unset', 'core.hooksPath');
  await expect(protectWorkspace(repo, folder)).rejects.toThrow(/npm run setup/);
});

it('remembers a workspace once', async () => {
  await protectWorkspace(repo, join(folder, 'private'));
  await protectWorkspace(repo, join(folder, 'private'));
  const list = readFileSync(join(repo, '.private-workspaces'), 'utf8');
  expect(list.trim().split('\n')).toHaveLength(1);
});

it('takes names from config but skips adapter names and short common values', () => {
  const config = { codeHost: { adapter: 'sample', settings: { repos: [{ id: 'zebra-app' }] } } };
  expect(configNames({ ...config, environment: 'prod' })).toEqual(['zebra-app']);
});

it('matches whole names only', () => {
  expect(findPrivateNames('atlases', ['atlas'])).toEqual([]);
  expect(findPrivateNames('the-Atlas.', ['atlas'])).toEqual(['atlas']);
});

it('excuses only plain words that are listed, and never a listed private name', async () => {
  const file = (name: string, text: string) => writeFileSync(join(folder, 'private', name), text);
  file('workspace.json', JSON.stringify({ repos: ['functions', 'zebra-app', 'ledger'] }));
  file('private-names.txt', 'ledger\n');
  file('common-words.txt', 'Functions\nledger\n');
  await protectWorkspace(repo, join(folder, 'private'));
  expect(await readPrivateNames(repo)).toEqual(['ledger', 'zebra-app']);
  file('common-words.txt', 'zebra-app\n');
  await expect(readPrivateNames(repo)).rejects.toThrow(/single words/);
});
