import { describe, expect, it } from 'vitest';
import { deployText, shippingText, worstShipping } from '../src/client/data/shipping.ts';
import type { Deploy } from '../src/model/schema.ts';
import { answer } from '../src/server/api.ts';
import { loadWorkspace } from '../src/workspace/config.ts';
import { openWorkspace } from '../src/workspace/open.ts';

const deploy = (waiting: number | null, commit: string | null = 'abcdef1234'): Deploy => ({
  repoId: 'shop',
  serviceId: 'web',
  commit,
  finishedAt: '2026-01-05T12:00:00Z',
  waiting,
});
const ready = (deploys: Deploy[]) =>
  ({ status: 'ready', value: { workspaceId: 'one', deploys } }) as const;

describe('shipping', () => {
  it('never calls something unknown up to date', () => {
    expect(worstShipping([])).toBe('unknown');
    expect(worstShipping([deploy(0), deploy(null)])).toBe('unknown');
    expect(worstShipping([deploy(0), deploy(null), deploy(2)])).toBe('waiting');
    expect(shippingText(ready([deploy(0), deploy(null)]), 'shop')).toBe('Shipping unknown');
    // Nothing newer, but no recorded version either.
    expect(worstShipping([deploy(0, null)])).toBe('unknown');
    expect(deployText(deploy(0, null))).toContain('no commits since');
    expect(shippingText(ready([deploy(1), deploy(3)]), 'shop')).toBe('3 commits since shipping');
    expect(shippingText(ready([deploy(0)]), 'shop')).toBe('All shipped');
    expect(shippingText(ready([]), 'shop')).toBe('Shipping not tracked');
    expect(shippingText({ status: 'failed' }, 'shop')).toBe("Couldn't check what shipped");
  });

  it('says when the live version was not recorded', () => {
    expect(deployText(deploy(1))).toBe('Version abcdef1 · shipped 2026-01-05 · 1 commit since');
    const unknown = { ...deploy(null, null), finishedAt: null };
    expect(deployText(unknown)).toBe('Version not recorded · ship date unknown · waiting unknown');
  });

  it('answers with a link for each service, and unknown where the code host fails', async () => {
    const workspace = openWorkspace(await loadWorkspace('samples/workspace'));
    const { status, body } = await answer(workspace, '/api/deploys');
    expect(status).toBe(200);
    const deploys = 'deploys' in body ? body.deploys : [];
    expect(deploys.find(({ serviceId }) => serviceId === 'a/orders')?.commit).not.toBeNull();
    // No pipeline is set for this repo, so its version can't be known.
    expect(deploys.find(({ repoId }) => repoId === 'warehouse')?.commit).toBeNull();
    workspace.codeHost.countSince = () => Promise.reject(new Error('offline'));
    const broken = await answer(workspace, '/api/deploys');
    expect('deploys' in broken.body && broken.body.deploys.map((d) => d.waiting)).toEqual(
      deploys.map(() => null),
    );
  });
});
