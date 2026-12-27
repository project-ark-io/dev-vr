import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { SampleCloud } from '../src/adapters/sample/cloud.ts';
import { loadWorkspace, workspaceSchema } from '../src/workspace/config.ts';
import { openWorkspace } from '../src/workspace/open.ts';
import { SampleCodeHost } from '../src/adapters/sample/code-host.ts';
import { cloudContract } from './contract/cloud.ts';
import { codeHostContract } from './contract/code-host.ts';

const config = await loadWorkspace('samples/workspace');

codeHostContract(
  'sample',
  () => SampleCodeHost.fromSettings(config.codeHost.settings),
  'storefront',
);
for (const cloud of config.clouds) {
  cloudContract(`sample ${cloud.id}`, () => SampleCloud.fromSettings(cloud.id, cloud.settings));
}

describe('sample workspace', () => {
  it('has 50 reachable pull requests and two clouds', async () => {
    const { codeHost, clouds } = openWorkspace(config);
    const repos = (await codeHost.listRepos()).filter((repo) => repo.id !== 'old-reports');
    const pages = await Promise.all(repos.map((repo) => codeHost.listPullRequests(repo.id, 50)));
    expect(pages.flatMap((page) => page.pullRequests)).toHaveLength(50);
    expect(clouds).toHaveLength(2);
  });

  it('rejects an unknown field, a missing value and an unknown adapter with a clear message', () => {
    expect(() => workspaceSchema.parse({ ...config, extra: true })).toThrow(/extra/);
    expect(() => workspaceSchema.parse({ ...config, name: undefined })).toThrow(/name/);
    const codeHost = { adapter: 'toString', settings: {} };
    expect(() => openWorkspace({ ...config, codeHost })).toThrow(/Unknown code host adapter/);
    const unknownSetting = { adapter: 'sample', settings: { repos: [], token: 'x' } };
    expect(() => openWorkspace({ ...config, codeHost: unknownSetting })).toThrow(/token/);
  });
});

it('keeps product names out of the general model', async () => {
  const files = await readdir('src/model');
  const text = await Promise.all(files.map((file) => readFile(`src/model/${file}`, 'utf8')));
  expect(text.join('\n')).not.toMatch(/github|gitlab|google|gcp|aws|amazon|azure|claude|codex/i);
});
