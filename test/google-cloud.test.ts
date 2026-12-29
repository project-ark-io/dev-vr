import { expect, it } from 'vitest';
import { GoogleCloud } from '../src/adapters/google-cloud/cloud.ts';
import { cloudContract } from './contract/cloud.ts';

const updateTime = '2026-01-05T12:00:00.123456Z';
const fn = (name: string, state = 'ACTIVE') => ({
  name: `projects/example-shop/locations/x/functions/${name}`,
  state,
  updateTime,
});
const service = (name: string, labels: Record<string, string>) => ({
  name: `projects/example-shop/locations/x/services/${name}`,
  updateTime,
  labels,
  terminalCondition: { state: 'CONDITION_SUCCEEDED' },
});

/** Answers like Google Cloud, from made-up data. The functions come in two pages. */
async function read(url: string): Promise<unknown> {
  const { hostname, pathname, searchParams } = new URL(url);
  if (hostname.startsWith('cloudfunctions')) {
    if (searchParams.get('pageToken')) return { functions: [fn('sendMail', 'FAILED')] };
    return { functions: [fn('orderTotal'), fn('orderList')], nextPageToken: 'two' };
  }
  if (hostname.startsWith('run')) {
    return {
      services: [
        service('web', { 'source-commit': 'abcdef1234' }),
        service('ordertotal', { 'firebase-functions-hash': 'x' }),
        service('new-thing', {}),
      ],
    };
  }
  if (hostname.startsWith('firebaserules')) {
    const name = 'projects/example-shop/releases/cloud.firestore';
    return { releases: [{ name, updateTime }] };
  }
  if (hostname.startsWith('firestore')) {
    return { databases: [{ name: 'projects/example-shop/databases/(default)' }] };
  }
  if (hostname.startsWith('firebasehosting')) {
    if (pathname.endsWith('/releases')) return { releases: [{ releaseTime: updateTime }] };
    return { sites: [{ name: 'projects/example-shop/sites/shop' }] };
  }
  if (hostname.startsWith('appengine')) {
    if (!pathname.endsWith('/versions')) return { services: [{ id: 'default' }] };
    const old = { createTime: '2025-01-01T00:00:00Z', servingStatus: 'STOPPED' };
    return { versions: [old, { createTime: updateTime, servingStatus: 'SERVING' }] };
  }
  return { items: [{ name: 'shop-files' }] };
}

const entry = (id: string, type: string, match?: string) => ({
  id,
  name: id,
  group: 'Shop',
  type,
  ...(match ? { match } : {}),
});
const settings = {
  project: 'example-shop',
  environment: 'prod',
  services: [
    entry('orders', 'functions', 'order.*'),
    entry('web', 'run', 'web'),
    entry('site', 'hosting'),
    entry('engine', 'app-engine'),
    entry('data', 'firestore'),
    entry('files', 'storage'),
  ],
  connections: [{ from: 'web', to: 'orders' }],
};
const open = () => GoogleCloud.fromSettings('shop', settings, read);

cloudContract('Google Cloud', open);

it('groups functions, and shows anything new instead of hiding it', async () => {
  const services = await open().listServices();
  const byId = new Map(services.map((item) => [item.id, item]));
  expect(byId.get('orders')).toMatchObject({
    kind: 'function',
    health: 'healthy',
    parts: ['orderList', 'orderTotal'],
    version: null,
  });
  expect(byId.get('shop/other-functions')).toMatchObject({ health: 'down', group: null });
  // The function that also runs on Cloud Run is not listed twice.
  expect(byId.get('shop/other-run')).toMatchObject({ name: 'Other Cloud Run', parts: [] });
  expect(byId.get('web')).toMatchObject({ version: 'abcdef1234', health: 'healthy' });
});

it('does not claim health or dates it was not given', async () => {
  const services = await open().listServices();
  const find = (id: string) => services.find((item) => item.id === id);
  expect(find('site')).toMatchObject({ health: 'unknown', updatedAt: '2026-01-05T12:00:00.123Z' });
  expect(find('data')).toMatchObject({ health: 'unknown', updatedAt: '2026-01-05T12:00:00.123Z' });
  expect(find('files')).toMatchObject({ health: 'unknown', updatedAt: null });
  expect(find('engine')).toMatchObject({ health: 'healthy' });
});

it('rejects a project name that could change the address it reads', () => {
  const bad = { ...settings, project: 'shop/../other' };
  expect(() => GoogleCloud.fromSettings('shop', bad, read)).toThrow(/project/);
});
