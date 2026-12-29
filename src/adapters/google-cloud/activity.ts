import { z } from 'zod';
import type { Activity } from '../../model/schema.ts';
import type { Read, ResourceType } from './resources.ts';

const hourMs = 3_600_000;
const hoursShown = 24;
/** Traffic is extra, so waiting for it must never cost the services themselves. */
const timeoutMs = 8000;

interface Metric {
  type: string;
  /** The label that holds the resource's name. */
  name: string;
  unit: Activity['unit'];
  /** The label that tells a failure from a success. Without one, failures are not known. */
  outcome?: { label: string; failed: (value: string) => boolean };
}

/** File storage has no count worth showing, so it is left unmeasured. */
const metrics: Partial<Record<ResourceType, Metric>> = {
  functions: {
    type: 'cloudfunctions.googleapis.com/function/execution_count',
    name: 'function_name',
    unit: 'runs',
    outcome: { label: 'status', failed: (value) => value !== 'ok' },
  },
  run: {
    type: 'run.googleapis.com/request_count',
    name: 'service_name',
    unit: 'requests',
    outcome: { label: 'response_code_class', failed: (value) => value === '5xx' },
  },
  'app-engine': {
    type: 'appengine.googleapis.com/http/server/response_count',
    name: 'module_id',
    unit: 'requests',
    outcome: { label: 'response_code', failed: (value) => Number(value) >= 500 },
  },
  firestore: {
    type: 'firestore.googleapis.com/document/read_ops_count',
    name: 'database_id',
    unit: 'reads',
  },
  hosting: {
    type: 'firebasehosting.googleapis.com/network/sent_bytes_count',
    name: 'site_name',
    unit: 'bytes',
  },
};

const labels = z.record(z.string(), z.string()).default({});
const seriesReply = z.object({
  timeSeries: z
    .array(
      z.object({
        metric: z.object({ labels }).default({ labels: {} }),
        resource: z.object({ labels }),
        points: z.array(
          z.object({
            interval: z.object({ endTime: z.string() }),
            value: z.object({ int64Value: z.string().optional() }),
          }),
        ),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});

/** Totals the traffic of some resources of one type. */
export type ActivityOf = (names: string[]) => Activity | null;
const unmeasured: ActivityOf = () => null;

/** Reads the last day by the hour. If that fails, traffic is unknown and nothing else is lost. */
export async function readActivity(
  project: string,
  type: ResourceType,
  read: Read,
  now = Date.now(),
): Promise<ActivityOf> {
  const metric = metrics[type];
  if (!metric) return unmeasured;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<ActivityOf>((resolve) => {
    timer = setTimeout(() => resolve(unmeasured), timeoutMs);
  });
  const found = readMetric(project, metric, { read, now }).catch(() => unmeasured);
  return Promise.race([found, late]).finally(() => clearTimeout(timer));
}

async function readMetric(
  project: string,
  { type, name, unit, outcome }: Metric,
  { read, now }: { read: Read; now: number },
): Promise<ActivityOf> {
  const query = new URLSearchParams({
    filter: `metric.type="${type}"`,
    'interval.startTime': new Date(now - hoursShown * hourMs).toISOString(),
    'interval.endTime': new Date(now).toISOString(),
    'aggregation.alignmentPeriod': `${hourMs / 1000}s`,
    'aggregation.perSeriesAligner': 'ALIGN_SUM',
    'aggregation.crossSeriesReducer': 'REDUCE_SUM',
  });
  query.append('aggregation.groupByFields', `resource.labels.${name}`);
  if (outcome) query.append('aggregation.groupByFields', `metric.labels.${outcome.label}`);
  const url = `https://monitoring.googleapis.com/v3/projects/${project}/timeSeries?${query}`;
  const reply = seriesReply.parse(await read(url));
  // Part of a total would look like a real one.
  if (reply.nextPageToken) return unmeasured;
  return (names) => {
    const hours = Array.from({ length: hoursShown }, () => 0);
    let errors = 0;
    for (const { metric, resource, points } of reply.timeSeries) {
      if (!names.includes(resource.labels[name] ?? '')) continue;
      const failed = outcome?.failed(metric.labels[outcome.label] ?? '') ?? false;
      for (const { interval, value } of points) {
        const ago = Math.round((now - Date.parse(interval.endTime)) / hourMs);
        const count = Number(value.int64Value ?? 0);
        if (ago < 0 || ago >= hoursShown) continue;
        hours[hoursShown - 1 - ago] = (hours[hoursShown - 1 - ago] ?? 0) + count;
        if (failed) errors += count;
      }
    }
    return { unit, hours, errors: outcome ? errors : null };
  };
}
