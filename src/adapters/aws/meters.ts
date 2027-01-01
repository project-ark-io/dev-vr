import { z } from 'zod';
import type { Read } from './calls.ts';
import type { Meter, Metric } from './traffic.ts';

/** The load balancers in front of each target group. */
export type TargetGroups = ReadonlyMap<string, string[]>;

const sum = (namespace: string, name: string, dimensions: Record<string, string>): Metric => ({
  namespace,
  name,
  stat: 'Sum',
  dimensions,
});
const reading = ['GetItem', 'BatchGetItem', 'Query', 'Scan'];

/**
 * What to count for each kind of resource. An RDS database reports no count of its use, and S3 only
 * for an extra charge, so neither is here.
 */
export const meters = {
  lambda(region: string, name: string): Meter {
    const of = { FunctionName: name };
    return {
      region,
      unit: 'runs',
      counts: [sum('AWS/Lambda', 'Invocations', of)],
      failures: [sum('AWS/Lambda', 'Errors', of)],
    };
  },
  /** Containers report no requests themselves, so this counts what their load balancer sent them. */
  ecs(region: string, groups: (string | undefined)[], known: TargetGroups): Meter | null {
    const all = groups.flatMap((group) =>
      (group ? (known.get(group) ?? []) : []).flatMap((balancer) => {
        const LoadBalancer = balancer.split(':loadbalancer/')[1] ?? '';
        const TargetGroup = group?.split(':').at(-1) ?? '';
        // Only this kind counts requests. The others only count connections.
        return LoadBalancer.startsWith('app/') ? [{ LoadBalancer, TargetGroup }] : [];
      }),
    );
    if (all.length === 0) return null;
    return {
      region,
      unit: 'requests',
      counts: all.map((of) => sum('AWS/ApplicationELB', 'RequestCount', of)),
      failures: all.map((of) => sum('AWS/ApplicationELB', 'HTTPCode_Target_5XX_Count', of)),
    };
  },
  dynamodb(region: string, name: string): Meter {
    // Nothing counts reads directly, but each one is timed, so this counts the timings.
    const counts = reading.map((Operation) => ({
      namespace: 'AWS/DynamoDB',
      name: 'SuccessfulRequestLatency',
      stat: 'SampleCount' as const,
      dimensions: { TableName: name, Operation },
    }));
    return { region, unit: 'reads', counts, failures: null };
  },
  sqs(region: string, name: string): Meter {
    const counts = [sum('AWS/SQS', 'NumberOfMessagesSent', { QueueName: name })];
    return { region, unit: 'messages', counts, failures: null };
  },
  sns(region: string, name: string): Meter {
    const counts = [sum('AWS/SNS', 'NumberOfMessagesPublished', { TopicName: name })];
    return { region, unit: 'messages', counts, failures: null };
  },
  cloudfront(region: string, id: string): Meter {
    const of = { DistributionId: id, Region: 'Global' };
    const counts = [sum('AWS/CloudFront', 'Requests', of)];
    return { region, unit: 'requests', counts, failures: null };
  },
};

/** Without these, traffic is unknown and the services themselves are still shown. */
export async function targetGroupsOf(region: string, read: Read | null): Promise<TargetGroups> {
  if (!read) return new Map();
  const reply = z.object({
    TargetGroups: z
      .array(
        z.object({
          TargetGroupArn: z.string(),
          LoadBalancerArns: z.array(z.string()).default([]),
        }),
      )
      .default([]),
  });
  try {
    const { TargetGroups } = reply.parse(await read(region, 'elbv2 describe-target-groups'));
    return new Map(TargetGroups.map((item) => [item.TargetGroupArn, item.LoadBalancerArns]));
  } catch {
    return new Map();
  }
}
