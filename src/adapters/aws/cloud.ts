import { z } from 'zod';
import type { CloudAdapter } from '../../model/adapters.ts';
import type { Connection, Service } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';
import { entriesOf, groupServices } from '../grouping.ts';
import { inTime } from '../in-time.ts';
import { reader, type Read } from './calls.ts';
import { keyOf, readers, type AwsResource, type ResourceType } from './resources.ts';
import { Traffic } from './traffic.ts';

const types = Object.keys(readers) as [ResourceType, ...ResourceType[]];
const products: Record<ResourceType, { label: string; kind: Service['kind'] }> = {
  lambda: { label: 'Lambda', kind: 'function' },
  ecs: { label: 'ECS', kind: 'compute' },
  cloudfront: { label: 'CloudFront', kind: 'website' },
  dynamodb: { label: 'DynamoDB', kind: 'database' },
  rds: { label: 'RDS', kind: 'database' },
  sqs: { label: 'SQS', kind: 'queue' },
  sns: { label: 'SNS', kind: 'queue' },
  s3: { label: 'S3', kind: 'storage' },
};
/** These belong to the whole account and are read from this one region. */
const worldwide: readonly ResourceType[] = ['s3', 'cloudfront'];
const worldwideRegion = 'us-east-1';

/** The server gives a cloud 20 seconds. Extras stop sooner, so they never cost the services. */
const statesMs = 9000;
const trafficMs = 16_000;

const settingsSchema = z.strictObject({
  /** Checked against the account that is signed in, so the wrong one is never shown. */
  account: z.string().regex(/^\d{12}$/, 'Use the 12-digit account number'),
  /** A profile the `aws` tool knows. Leave out to use its default. */
  profile: z
    .string()
    .regex(/^[\w.@/+-]+$/)
    .optional(),
  regions: z.array(z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/)).min(1),
  environment: z.string().min(1),
  services: entriesOf(types),
  connections: z.array(z.strictObject({ from: z.string(), to: z.string() })).default([]),
});
type Settings = z.infer<typeof settingsSchema>;

/** Reads one AWS account with whatever the `aws` tool is signed in with. */
export class Aws implements CloudAdapter {
  readonly #id: string;
  readonly #settings: Settings;
  readonly #read: Read;
  readonly #traffic: Traffic;

  constructor(id: string, settings: Settings, read: Read = reader(settings.profile)) {
    this.#id = id;
    this.#settings = settings;
    this.#read = read;
    this.#traffic = new Traffic(read);
  }

  static fromSettings(id: string, settings: unknown, read?: Read): Aws {
    const parsed = parseSettings(settingsSchema, settings, `Settings for cloud ${id}`);
    return new Aws(id, parsed, read);
  }

  async listServices(): Promise<Service[]> {
    const started = Date.now();
    await this.#checkAccount();
    const { environment, services: entries } = this.#settings;
    const used = [...new Set(entries.map(({ type }) => type))];
    const [versions, ...lists] = await Promise.all([
      inTime(this.#versions(used), statesMs, new Map<string, string>()),
      ...used.map((type) => this.#find(type, started + statesMs)),
    ]);
    const found = new Map(
      used.map((type, index) => [
        type,
        (lists[index] ?? []).map((item) => ({ ...item, version: versions.get(item.key) ?? null })),
      ]),
    );
    const meters = [...found.values()].flat().flatMap(({ meter }) => meter ?? []);
    const left = started + trafficMs - Date.now();
    const activityOf = await inTime(this.#traffic.load(meters), left, () => null);
    return groupServices(found, {
      cloudId: this.#id,
      environment,
      entries,
      products,
      quiet: ['s3'],
      activityOf: (_type, resources) => activityOf(resources.map(({ meter }) => meter)),
    });
  }

  async listConnections(): Promise<Connection[]> {
    return this.#settings.connections;
  }

  async #checkAccount(): Promise<void> {
    const reply = await this.#read(this.#regionsOf()[0] ?? '', 'sts get-caller-identity');
    const { Account } = z.object({ Account: z.string() }).parse(reply);
    if (Account !== this.#settings.account) throw new Error('Signed in to a different account');
  }

  #regionsOf(type?: ResourceType): string[] {
    if (type && worldwide.includes(type)) return [worldwideRegion];
    return [...new Set(this.#settings.regions)];
  }

  async #find(type: ResourceType, until: number): Promise<AwsResource[]> {
    const { account } = this.#settings;
    const read = this.#read;
    const places = this.#regionsOf(type).map((region) => ({ region, account, read, until }));
    return (await Promise.all(places.map((place) => readers[type](place)))).flat();
  }

  /** The commit each resource says it runs, from its `source-commit` tag. */
  async #versions(used: ResourceType[]): Promise<Map<string, string>> {
    const reply = z.object({
      ResourceTagMappingList: z
        .array(
          z.object({
            ResourceARN: z.string(),
            Tags: z.array(z.object({ Key: z.string(), Value: z.string() })).default([]),
          }),
        )
        .default([]),
    });
    const regions = new Set(used.flatMap((type) => this.#regionsOf(type)));
    const input = { TagFilters: [{ Key: 'source-commit' }] };
    const replies = await Promise.all(
      [...regions].map((region) =>
        this.#read(region, 'resourcegroupstaggingapi get-resources', input),
      ),
    );
    return new Map(
      replies
        .flatMap((item) => reply.parse(item).ResourceTagMappingList)
        .flatMap(({ ResourceARN, Tags }) => {
          const commit = Tags.find(({ Key }) => Key === 'source-commit')?.Value ?? '';
          return /^[0-9a-f]{7,40}$/.test(commit) ? [[keyOf(ResourceARN), commit] as const] : [];
        }),
    );
  }
}
