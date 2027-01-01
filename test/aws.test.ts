import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { calls, reader } from '../src/adapters/aws/calls.ts';
import { Aws } from '../src/adapters/aws/cloud.ts';
import { Traffic, type Meter } from '../src/adapters/aws/traffic.ts';
import { GoogleCloud } from '../src/adapters/google-cloud/cloud.ts';
import { servicesReply } from '../src/model/api.ts';
import { answer } from '../src/server/api.ts';
import { loadWorkspace } from '../src/workspace/config.ts';
import { openWorkspace } from '../src/workspace/open.ts';
import { cloudContract } from './contract/cloud.ts';
import { awsSettings, fakeAws } from './support/aws.ts';

const open = (read = fakeAws().read) => Aws.fromSettings('shop', awsSettings, read);
const byId = async (cloud: Aws) =>
  new Map((await cloud.listServices()).map((item) => [item.id, item]));

cloudContract('AWS', () => open());

it('groups resources across regions, and shows anything new instead of hiding it', async () => {
  const services = await byId(open());
  expect(services.get('orders')).toMatchObject({
    kind: 'function',
    health: 'healthy',
    updatedAt: '2026-01-05T12:00:00.123Z',
    parts: ['orderList', 'orderTotal (eu-west-1)', 'orderTotal (us-east-1)'],
    version: null,
  });
  expect(services.get('orders')?.details).toContainEqual({
    label: 'Runs in',
    value: 'eu-west-1, us-east-1',
  });
  expect(services.get('shop/other-lambda')).toMatchObject({ health: 'down', group: null });
  expect(services.get('shop/other-ecs')?.parts).toHaveLength(8);
  expect(services.has('shop/other-s3')).toBe(false);
  expect(services.get('web')).toMatchObject({ kind: 'compute', version: 'abcdef1234' });
  expect(services.get('carts')).toMatchObject({ kind: 'database', version: null });
});

it('takes health from what each resource says, and claims none it was not given', async () => {
  const services = await byId(open());
  const health = (id: string) => services.get(id)?.health;
  expect(['web', 'worker', 'site', 'carts', 'db'].map(health)).toEqual(Array(5).fill('healthy'));
  expect(['mail', 'slow'].map(health)).toEqual(['degraded', 'degraded']);
  expect(['gone', 'full'].map(health)).toEqual(['down', 'down']);
  expect(['jobs', 'sold', 'files', 'shop/other-rds'].map(health)).toEqual(Array(4).fill('unknown'));
  expect(services.get('jobs')?.updatedAt).toBeNull();
});

it('adds up traffic by the hour, and tells quiet from unmeasured', async () => {
  const services = await byId(open());
  const activity = (id: string) => services.get(id)?.activity;
  const middle = Array<number>(22).fill(0);
  // Three functions, each with the same made-up use and as many failures.
  expect(activity('orders')).toEqual({ unit: 'runs', hours: [6, ...middle, 9], errors: 15 });
  expect(activity('web')).toEqual({ unit: 'requests', hours: [2, ...middle, 3], errors: 5 });
  expect(activity('carts')).toEqual({ unit: 'reads', hours: [8, ...middle, 12], errors: null });
  expect(activity('jobs')).toEqual({ unit: 'messages', hours: [0, ...middle, 0], errors: null });
  expect(activity('sold')).toMatchObject({ unit: 'messages' });
  for (const id of ['worker', 'db', 'files']) expect(activity(id)).toBeNull();
});

it('keeps every service when the extras are refused', async () => {
  const refuse = () => Promise.reject(new Error('refused'));
  const { read } = fakeAws({
    'cloudwatch get-metric-data': refuse,
    'resourcegroupstaggingapi get-resources': refuse,
    'lambda get-function-configuration': refuse,
    'elbv2 describe-target-groups': refuse,
  });
  const services = await byId(open(read));
  expect([...services.keys()]).toEqual([...(await byId(open())).keys()]);
  expect([...services.values()].every(({ activity }) => activity === null)).toBe(true);
  expect(services.get('orders')?.health).toBe('unknown');
  expect(services.get('web')).toMatchObject({ health: 'healthy', version: null });
});

it('stops waiting for extras that never come', async () => {
  vi.useFakeTimers();
  try {
    const never = () => new Promise(() => {});
    const { read } = fakeAws({
      'cloudwatch get-metric-data': never,
      'resourcegroupstaggingapi get-resources': never,
      'lambda get-function-configuration': never,
    });
    const found = byId(open(read));
    await vi.advanceTimersByTimeAsync(17_000);
    expect((await found).get('orders')).toMatchObject({ health: 'unknown', activity: null });
  } finally {
    vi.useRealTimers();
  }
});

it('shows nothing from an account other than the one named', async () => {
  const { read, made } = fakeAws({
    'sts get-caller-identity': () => ({ Account: '999999999999' }),
  });
  await expect(open(read).listServices()).rejects.toThrow('different account');
  expect(made).toHaveLength(1);
});

it('rejects settings that could change what it reads', () => {
  for (const bad of [{ account: '12' }, { regions: ['us-east-1 --x'] }, { regions: [] }]) {
    expect(() => Aws.fromSettings('shop', { ...awsSettings, ...bad })).toThrow('not valid');
  }
  expect(() => Aws.fromSettings('shop', { ...awsSettings, profile: 'a b' })).toThrow(/profile/);
});

it('can only read, and its policy grants exactly what it calls', () => {
  for (const call of Object.keys(calls)) expect(call).toMatch(/^[a-z0-9]+ (get|list|describe)-/);
  const policy = JSON.parse(readFileSync('docs/aws-policy.json', 'utf8'));
  const needed = Object.values(calls).filter((permission) => permission !== null);
  expect(policy.Statement).toHaveLength(1);
  expect(policy.Statement[0].Action.toSorted()).toEqual(needed.toSorted());
});

it('runs a few commands at once, and never lets a name become an option', async () => {
  const ran: string[][] = [];
  let running = 0;
  let most = 0;
  const read = reader('work', async (program, args) => {
    ran.push([program, ...args]);
    most = Math.max(most, (running += 1));
    await new Promise((done) => setTimeout(done, 1));
    running -= 1;
    return args.includes('list-queues') ? '' : '{"ok":true}';
  });
  const input = { FunctionName: '--profile=other' };
  const replies = await Promise.all([
    read('us-east-1', 'sqs list-queues'),
    ...Array.from({ length: 30 }, () =>
      read('us-east-1', 'lambda get-function-configuration', input),
    ),
  ]);
  expect(replies.slice(0, 2)).toEqual([{}, { ok: true }]);
  expect(most).toBe(8);
  expect(ran).toHaveLength(31);
  expect(ran[1]).toEqual([
    ...['aws', 'lambda', 'get-function-configuration', '--region=us-east-1', '--output=json'],
    ...['--profile=work', '--cli-input-json={"FunctionName":"--profile=other"}'],
  ]);
});

it('reuses paid traffic totals for ten minutes, and never shows part of a total', async () => {
  const meter = (name: string): Meter => ({
    region: 'us-east-1',
    unit: 'runs',
    counts: [{ namespace: 'x', name, stat: 'Sum', dimensions: {} }],
    failures: null,
  });
  const meters = Array.from({ length: 251 }, (_, index) => meter(`m${index}`));
  const { read, made } = fakeAws();
  let now = Date.parse('2026-01-05T12:02:00Z');
  const traffic = new Traffic(read, () => now);
  const activityOf = await traffic.load(meters);
  expect(activityOf(meters)?.hours[0]).toBe(502);
  expect(activityOf([...meters, null])).toBeNull();
  expect(made).toHaveLength(2);
  now += 9 * 60_000;
  await traffic.load(meters);
  expect(made).toHaveLength(2);
  now += 60_000;
  await traffic.load(meters);
  expect(made).toHaveLength(4);

  const cut = { MetricDataResults: [{ Id: 'm0', Values: [1], StatusCode: 'PartialData' }] };
  const partial = new Traffic(fakeAws({ 'cloudwatch get-metric-data': () => cut }).read);
  expect((await partial.load([meter('a')]))([meter('a')])).toBeNull();
});

it('shares one map with another cloud, and each works when the other fails', async () => {
  const sample = openWorkspace(await loadWorkspace('samples/workspace'));
  const settings = {
    project: 'example-shop',
    environment: 'prod',
    services: [{ id: 'g/files', name: 'files', group: 'Shop', type: 'storage' }],
  };
  const files = async () => ({ items: [{ name: 'files' }] });
  const refuse = () => Promise.reject(new Error('refused'));
  const show = async (google: () => Promise<unknown>, aws = fakeAws().read) => {
    const clouds = [
      { id: 'one', adapter: GoogleCloud.fromSettings('one', settings, google) },
      { id: 'two', adapter: Aws.fromSettings('two', awsSettings, aws) },
    ];
    const { body } = await answer({ ...sample, clouds }, '/api/services');
    const { services, unreachable } = servicesReply.parse(body);
    return { from: [...new Set(services.map(({ cloudId }) => cloudId))], unreachable };
  };
  expect(await show(files)).toEqual({ from: ['one', 'two'], unreachable: [] });
  expect(await show(refuse)).toEqual({ from: ['two'], unreachable: ['one'] });
  expect(await show(files, refuse)).toEqual({ from: ['one'], unreachable: ['two'] });
});

it('never passes on the settings that come with a function', async () => {
  expect(JSON.stringify(await open().listServices())).not.toContain('made-up-secret');
});
