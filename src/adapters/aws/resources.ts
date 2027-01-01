import { z } from 'zod';
import type { Service } from '../../model/schema.ts';
import type { Resource } from '../grouping.ts';
import { inTime } from '../in-time.ts';
import type { Read } from './calls.ts';
import { meters, targetGroupsOf } from './meters.ts';
import { inGroups, type Meter } from './traffic.ts';

export interface AwsResource extends Resource {
  /** Its ARN without the partition, which is how its tags are found. */
  key: string;
  meter: Meter | null;
}

export interface Place {
  region: string;
  account: string;
  read: Read;
  /** When to stop waiting for states that need a call each. */
  until: number;
}

type Health = Service['health'];
const names = z.array(z.string()).default([]);
const time = (value: string | undefined) => (value ? new Date(value).toISOString() : null);
const last = (path: string) => path.split(/[:/]/).at(-1) ?? path;
export const keyOf = (arn: string) => arn.split(':').slice(2).join(':');

const functionStates: Record<string, Health> = {
  Active: 'healthy',
  ActiveNonInvocable: 'down',
  // Put to sleep after weeks without use. It wakes when called.
  Inactive: 'healthy',
  Failed: 'down',
};
const tableStates: Record<string, Health> = {
  ACTIVE: 'healthy',
  UPDATING: 'healthy',
  INACCESSIBLE_ENCRYPTION_CREDENTIALS: 'down',
  REPLICATION_NOT_AUTHORIZED: 'degraded',
  ARCHIVING: 'down',
  ARCHIVED: 'down',
};

/** These stay up while this happens. A status in neither list is unknown, never assumed. */
const databaseUp =
  /^(available|backing-up|modifying|storage-optimization|configuring-.*|renaming|.*-upgrade)$/;
const databaseDown =
  /^(stopped|stopping|failed|storage-full|inaccessible-encryption-credentials.*|incompatible-.*|restore-error|insufficient-capacity)$/;

/** Reads each kind of resource in one region. */
export const readers = {
  async lambda({ region, read, until }: Place): Promise<AwsResource[]> {
    const { Functions: found } = z
      .object({
        Functions: z
          .array(
            z.object({
              FunctionName: z.string(),
              FunctionArn: z.string(),
              LastModified: z.string(),
            }),
          )
          .default([]),
      })
      .parse(await read(region, 'lambda list-functions'));
    const state = z.object({
      State: z.string().optional(),
      LastUpdateStatus: z.string().optional(),
    });
    // The list leaves out each function's state. Its reply also holds settings, dropped here.
    const health = await eachInTime(found, until, async ({ FunctionName }): Promise<Health> => {
      const reply = await read(region, 'lambda get-function-configuration', { FunctionName });
      const { State = '', LastUpdateStatus } = state.parse(reply);
      const now = functionStates[State] ?? 'unknown';
      // The last update didn't work, but the version before it still runs.
      return now === 'healthy' && LastUpdateStatus === 'Failed' ? 'degraded' : now;
    });
    return found.map(({ FunctionName: name, FunctionArn, LastModified }, index) => ({
      ...resource(name, region, keyOf(FunctionArn)),
      health: health[index] ?? 'unknown',
      updatedAt: time(LastModified),
      meter: meters.lambda(region, name),
    }));
  },

  async ecs(place: Place): Promise<AwsResource[]> {
    const { region, read } = place;
    const { clusterArns } = z
      .object({ clusterArns: names })
      .parse(await read(region, 'ecs list-clusters'));
    const found = (await Promise.all(clusterArns.map((arn) => containers(place, arn)))).flat();
    const groupsUsed = found.flatMap((item) => item.loadBalancers);
    const groups = await targetGroupsOf(region, groupsUsed.length ? read : null);
    return found
      .filter(({ status }) => status !== 'INACTIVE')
      .map((item) => {
        const shipping = item.deployments.find(({ status }) => status === 'PRIMARY');
        return {
          ...resource(item.serviceName, region, keyOf(item.serviceArn)),
          health: containerHealth(item, shipping?.rolloutState),
          updatedAt: time(shipping?.createdAt),
          meter: meters.ecs(
            region,
            item.loadBalancers.map(({ targetGroupArn }) => targetGroupArn),
            groups,
          ),
        };
      });
  },

  async dynamodb({ region, account, read, until }: Place): Promise<AwsResource[]> {
    const { TableNames } = z
      .object({ TableNames: names })
      .parse(await read(region, 'dynamodb list-tables'));
    const table = z.object({ Table: z.object({ TableStatus: z.string() }) });
    const health = await eachInTime(TableNames, until, async (TableName) => {
      const reply = table.parse(await read(region, 'dynamodb describe-table', { TableName }));
      return tableStates[reply.Table.TableStatus] ?? 'unknown';
    });
    return TableNames.map((name, index) => ({
      ...resource(name, region, `dynamodb:${region}:${account}:table/${name}`),
      health: health[index] ?? 'unknown',
      meter: meters.dynamodb(region, name),
    }));
  },

  async rds({ region, read }: Place): Promise<AwsResource[]> {
    const { DBInstances } = z
      .object({
        DBInstances: z
          .array(
            z.object({
              DBInstanceIdentifier: z.string(),
              DBInstanceArn: z.string(),
              DBInstanceStatus: z.string().default(''),
            }),
          )
          .default([]),
      })
      .parse(await read(region, 'rds describe-db-instances'));
    return DBInstances.map(({ DBInstanceIdentifier, DBInstanceArn, DBInstanceStatus: status }) => ({
      ...resource(DBInstanceIdentifier, region, keyOf(DBInstanceArn)),
      health: databaseUp.test(status) ? 'healthy' : databaseDown.test(status) ? 'down' : 'unknown',
    }));
  },

  async sqs({ region, account, read }: Place): Promise<AwsResource[]> {
    const { QueueUrls } = z
      .object({ QueueUrls: names })
      .parse(await read(region, 'sqs list-queues'));
    return QueueUrls.map(last).map((name) => ({
      ...resource(name, region, `sqs:${region}:${account}:${name}`),
      meter: meters.sqs(region, name),
    }));
  },

  async sns({ region, read }: Place): Promise<AwsResource[]> {
    const { Topics } = z
      .object({ Topics: z.array(z.object({ TopicArn: z.string() })).default([]) })
      .parse(await read(region, 'sns list-topics'));
    return Topics.map(({ TopicArn }) => ({
      ...resource(last(TopicArn), region, keyOf(TopicArn)),
      meter: meters.sns(region, last(TopicArn)),
    }));
  },

  async s3({ region, read }: Place): Promise<AwsResource[]> {
    const { Buckets } = z
      .object({ Buckets: z.array(z.object({ Name: z.string() })).default([]) })
      .parse(await read(region, 's3api list-buckets'));
    return Buckets.map(({ Name }) => resource(Name, null, `s3:::${Name}`));
  },

  async cloudfront({ region, read }: Place): Promise<AwsResource[]> {
    const site = z.object({
      Id: z.string(),
      ARN: z.string(),
      Enabled: z.boolean(),
      LastModifiedTime: z.string(),
      DomainName: z.string(),
      Aliases: z.object({ Items: names }).default({ Items: [] }),
    });
    const { DistributionList } = z
      .object({
        DistributionList: z.object({ Items: z.array(site).default([]) }).default({ Items: [] }),
      })
      .parse(await read(region, 'cloudfront list-distributions'));
    return DistributionList.Items.map((item) => ({
      ...resource(item.Aliases.Items[0] ?? item.DomainName, null, keyOf(item.ARN)),
      // The old version is still served while a change spreads.
      health: item.Enabled ? 'healthy' : 'down',
      updatedAt: time(item.LastModifiedTime),
      meter: meters.cloudfront(region, item.Id),
    }));
  },
} satisfies Record<string, (place: Place) => Promise<AwsResource[]>>;

export type ResourceType = keyof typeof readers;

/** Nothing is claimed until a reader fills it in. */
const resource = (name: string, region: string | null, key: string): AwsResource => ({
  name,
  // Left out for something that isn't in any one region.
  ...(region ? { place: region } : {}),
  key,
  health: 'unknown',
  updatedAt: null,
  version: null,
  meter: null,
});

const container = z.object({
  serviceName: z.string(),
  serviceArn: z.string(),
  status: z.string(),
  desiredCount: z.number(),
  runningCount: z.number(),
  loadBalancers: z.array(z.object({ targetGroupArn: z.string().optional() })).default([]),
  deployments: z
    .array(
      z.object({
        status: z.string(),
        createdAt: z.string().optional(),
        rolloutState: z.string().optional(),
      }),
    )
    .default([]),
});
type Container = z.infer<typeof container>;

async function containers({ region, read }: Place, cluster: string): Promise<Container[]> {
  const { serviceArns } = z
    .object({ serviceArns: names })
    .parse(await read(region, 'ecs list-services', { cluster }));
  // It describes at most ten at a time.
  const replies = await Promise.all(
    inGroups(serviceArns, 10).map((services) =>
      read(region, 'ecs describe-services', { cluster, services }),
    ),
  );
  return replies.flatMap(
    (reply) => z.object({ services: z.array(container) }).parse(reply).services,
  );
}

/** Running none because none are wanted is how a quiet worker rests, so that is healthy. */
function containerHealth(item: Container, rollout: string | undefined): Health {
  if (item.desiredCount > 0 && item.runningCount === 0) return 'down';
  return item.runningCount < item.desiredCount || rollout === 'FAILED' ? 'degraded' : 'healthy';
}

/** Reads a detail of each item. One that fails or is too late stays undefined. */
async function eachInTime<Item, Detail>(
  items: Item[],
  until: number,
  read: (item: Item) => Promise<Detail>,
): Promise<(Detail | undefined)[]> {
  const found = new Array<Detail | undefined>(items.length).fill(undefined);
  const queue = [...items.entries()];
  const worker = async () => {
    for (let next = queue.shift(); next && Date.now() < until; next = queue.shift()) {
      const [index, item] = next;
      found[index] = await read(item).catch(() => undefined);
    }
  };
  // A few at a time, so nothing is left waiting to start once time is up.
  const workers = Promise.all(Array.from({ length: 6 }, worker)).then(() => undefined);
  await inTime(workers, until - Date.now(), undefined);
  return [...found];
}
