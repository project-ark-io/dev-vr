import { run, type Run } from '../command.ts';

/**
 * Every call this adapter can make, with the permission it needs. All of them only read, and the
 * type stops any other from being made. docs/aws-policy.json grants exactly these.
 */
export const calls = {
  'sts get-caller-identity': null,
  'lambda list-functions': 'lambda:ListFunctions',
  'lambda get-function-configuration': 'lambda:GetFunctionConfiguration',
  'ecs list-clusters': 'ecs:ListClusters',
  'ecs list-services': 'ecs:ListServices',
  'ecs describe-services': 'ecs:DescribeServices',
  'elbv2 describe-target-groups': 'elasticloadbalancing:DescribeTargetGroups',
  'dynamodb list-tables': 'dynamodb:ListTables',
  'dynamodb describe-table': 'dynamodb:DescribeTable',
  'rds describe-db-instances': 'rds:DescribeDBInstances',
  'sqs list-queues': 'sqs:ListQueues',
  'sns list-topics': 'sns:ListTopics',
  's3api list-buckets': 's3:ListAllMyBuckets',
  'cloudfront list-distributions': 'cloudfront:ListDistributions',
  'cloudwatch get-metric-data': 'cloudwatch:GetMetricData',
  'resourcegroupstaggingapi get-resources': 'tag:GetResources',
} as const satisfies Record<string, string | null>;

export type Call = keyof typeof calls;
export type Read = (region: string, call: Call, input?: object) => Promise<unknown>;

/** Each call starts a program, so only this many run at once. */
const atOnce = 8;

/**
 * Reads with the `aws` tool and whatever it is signed in with, so this app never holds a key. The
 * tool fetches every page of a long list by itself.
 */
export function reader(profile: string | undefined, runTool: Run = run): Read {
  const free = limit(atOnce);
  return (region, call, input) =>
    free(async () => {
      const text = await runTool('aws', [
        ...call.split(' '),
        `--region=${region}`,
        '--output=json',
        ...(profile ? [`--profile=${profile}`] : []),
        // As one JSON value, so a name can never be read as an option.
        ...(input ? [`--cli-input-json=${JSON.stringify(input)}`] : []),
      ]);
      // It prints nothing at all for some empty lists.
      return text.trim() ? JSON.parse(text) : {};
    });
}

function limit(most: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= most) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await work();
    } finally {
      // Hands its place straight to the next one, so the count stays right.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
