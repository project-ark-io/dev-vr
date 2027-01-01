import type { Call, Read } from '../../src/adapters/aws/calls.ts';

export const account = '123456789012';
const region = 'us-east-1';
const changed = '2026-01-05T12:00:00.123000+00:00';
const fn = (name: string, where = region) => ({
  FunctionName: name,
  FunctionArn: `arn:aws:lambda:${where}:${account}:function:${name}`,
  LastModified: '2026-01-05T12:00:00.123+0000',
  Environment: { Variables: { PASSWORD: 'made-up-secret' } },
});
const states: Record<string, object> = {
  sendMail: { State: 'Active', LastUpdateStatus: 'Failed' },
  broken: { State: 'Failed' },
};

const balancers = `arn:aws:elasticloadbalancing:${region}:${account}`;
const webGroup = `${balancers}:targetgroup/web/1a`;
const container = (name: string, desiredCount: number, runningCount: number) => ({
  serviceName: name,
  serviceArn: `arn:aws:ecs:${region}:${account}:service/main/${name}`,
  status: 'ACTIVE',
  desiredCount,
  runningCount,
  loadBalancers: name === 'web' ? [{ targetGroupArn: webGroup, containerPort: 80 }] : [],
  deployments: [{ status: 'PRIMARY', createdAt: changed, rolloutState: 'COMPLETED' }],
});
export const containers = [
  container('web', 2, 2),
  container('worker', 0, 0),
  container('slow', 3, 1),
  container('gone', 2, 0),
  // More than ten, which takes a second call to describe.
  ...Array.from({ length: 8 }, (_, index) => container(`extra-${index}`, 1, 1)),
];

interface Query {
  Id: string;
  MetricStat: {
    Stat: string;
    Metric: { MetricName: string; Dimensions: { Name: string; Value: string }[] };
  };
}
interface Input {
  FunctionName?: string;
  TableName?: string;
  services?: string[];
  StartTime?: string;
  MetricDataQueries?: Query[];
}

/** Each metric has 2 in the first hour and 3 in the last. A name holding "quiet" has none. */
function traffic({ StartTime = '', MetricDataQueries = [] }: Input) {
  const start = Date.parse(StartTime);
  const at = (minutes: number) => new Date(start + minutes * 60_000).toISOString();
  const results = MetricDataQueries.flatMap(({ Id, MetricStat: { Metric } }) => {
    const quiet = Metric.Dimensions.some(({ Value }) => Value.includes('quiet'));
    if (quiet) return [{ Id, Timestamps: [], Values: [], StatusCode: 'Complete' }];
    return [
      {
        Id,
        Timestamps: [at(23 * 60 + 55), at(23 * 60)],
        Values: [1, 2],
        StatusCode: 'PartialData',
      },
      { Id, Timestamps: [at(0)], Values: [2], StatusCode: 'Complete' },
    ];
  });
  return { MetricDataResults: results, Messages: [] };
}

const replies: Record<Call, (input: Input, where: string) => unknown> = {
  'sts get-caller-identity': () => ({ Account: account }),
  'lambda list-functions': (_, where) => ({
    Functions:
      where === region
        ? ['orderTotal', 'orderList', 'sendMail', 'broken'].map((name) => fn(name))
        : [fn('orderTotal', where)],
  }),
  'lambda get-function-configuration': ({ FunctionName = '' }) =>
    states[FunctionName] ?? { State: 'Active', LastUpdateStatus: 'Successful' },
  'ecs list-clusters': (_, where) => ({
    clusterArns: where === region ? [`arn:aws:ecs:${region}:${account}:cluster/main`] : [],
  }),
  'ecs list-services': () => ({ serviceArns: containers.map(({ serviceArn }) => serviceArn) }),
  'ecs describe-services': ({ services = [] }) => {
    if (services.length > 10) throw new Error('Too many services');
    return { services: containers.filter((item) => services.includes(item.serviceArn)) };
  },
  'elbv2 describe-target-groups': () => ({
    TargetGroups: [
      { TargetGroupArn: webGroup, LoadBalancerArns: [`${balancers}:loadbalancer/app/web/2b`] },
    ],
  }),
  'dynamodb list-tables': (_, where) => ({ TableNames: where === region ? ['carts'] : [] }),
  'dynamodb describe-table': () => ({ Table: { TableStatus: 'ACTIVE' } }),
  'rds describe-db-instances': (_, where) => ({
    DBInstances: (where === region ? ['available', 'storage-full', 'something-new'] : []).map(
      (status) => ({
        DBInstanceIdentifier: `db-${status}`,
        DBInstanceArn: `arn:aws:rds:${region}:${account}:db:db-${status}`,
        DBInstanceStatus: status,
      }),
    ),
  }),
  // The tool prints nothing for a region without queues, which is read as an empty object.
  'sqs list-queues': (_, where) =>
    where === region
      ? { QueueUrls: [`https://sqs.${region}.amazonaws.com/${account}/quiet-jobs`] }
      : {},
  'sns list-topics': (_, where) => ({
    Topics: where === region ? [{ TopicArn: `arn:aws:sns:${region}:${account}:sold` }] : [],
  }),
  's3api list-buckets': () => ({ Buckets: [{ Name: 'shop-files' }, { Name: 'shop-logs' }] }),
  'cloudfront list-distributions': () => ({
    DistributionList: {
      Items: [
        {
          Id: 'E1',
          ARN: `arn:aws:cloudfront::${account}:distribution/E1`,
          Enabled: true,
          Status: 'Deployed',
          LastModifiedTime: changed,
          DomainName: 'x.cloudfront.net',
          Aliases: { Quantity: 1, Items: ['shop.example.com'] },
        },
      ],
    },
  }),
  'cloudwatch get-metric-data': traffic,
  'resourcegroupstaggingapi get-resources': () => ({
    ResourceTagMappingList: [
      ['ecs', 'service/main/web', 'abcdef1234'],
      ['dynamodb', 'table/carts', 'not a commit'],
    ].map(([product, name, Value]) => ({
      ResourceARN: `arn:aws:${product}:${region}:${account}:${name}`,
      Tags: [{ Key: 'source-commit', Value }],
    })),
  }),
};

/** Answers like AWS, from made-up data. Any call can be given another answer. */
export function fakeAws(other: Partial<Record<Call, () => unknown>> = {}) {
  const made: { region: string; call: Call; input: object | undefined }[] = [];
  const read: Read = async (where, call, input) => {
    made.push({ region: where, call, input });
    return structuredClone(await (other[call] ?? replies[call])(input ?? {}, where));
  };
  return { read, made };
}

const entry = (id: string, type: string, match?: string) => ({
  id,
  name: id,
  group: 'Shop',
  type,
  ...(match ? { match } : {}),
});
export const awsSettings = {
  account,
  regions: [region, 'eu-west-1'],
  environment: 'prod',
  services: [
    entry('orders', 'lambda', 'order.*'),
    entry('mail', 'lambda', 'sendMail'),
    entry('web', 'ecs', 'web'),
    entry('worker', 'ecs', 'worker'),
    entry('slow', 'ecs', 'slow'),
    entry('gone', 'ecs', 'gone'),
    entry('site', 'cloudfront'),
    entry('carts', 'dynamodb'),
    entry('db', 'rds', 'db-available'),
    entry('full', 'rds', 'db-storage-full'),
    entry('jobs', 'sqs'),
    entry('sold', 'sns'),
    entry('files', 's3', 'shop-files'),
  ],
  connections: [{ from: 'web', to: 'orders' }],
};
