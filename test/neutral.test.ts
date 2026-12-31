import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const names =
  /google|gcp|gcloud|firebase|firestore|cloud ?run|\baws\b|amazon|lambda|dynamo|azure|github|gitlab|claude|codex|tmux/i;
/** Adapters know their own source, and this one file picks which to use. */
const allowed = [join('src', 'adapters'), join('src', 'workspace', 'open.ts')];

it('names no cloud, code host or agent tool outside its adapters', () => {
  const files = readdirSync('src', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|css|html)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => !allowed.some((start) => file.startsWith(start)));
  expect(files.length).toBeGreaterThan(50);
  const found = [...files, 'index.html'].filter((file) => names.test(readFileSync(file, 'utf8')));
  expect(found).toEqual([]);
});
