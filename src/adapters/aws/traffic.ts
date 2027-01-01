import { z } from 'zod';
import type { Activity } from '../../model/schema.ts';
import type { Read } from './calls.ts';

const hourMs = 3_600_000;
const hoursShown = 24;
const periodMs = 300_000;
/** CloudWatch charges for each metric read, so the same totals are used for this long. */
const reuseMs = 10 * 60_000;
/** Keeps one call within the 500 CloudWatch allows and the length a command can have. */
const mostPerCall = 250;

export interface Metric {
  namespace: string;
  name: string;
  /** SampleCount counts the calls behind a metric that measures something else, such as time. */
  stat: 'Sum' | 'SampleCount';
  dimensions: Record<string, string>;
}

/** What to add up to know how much one resource was used. */
export interface Meter {
  region: string;
  unit: Activity['unit'];
  counts: Metric[];
  /** Null when failures aren't reported. */
  failures: Metric[] | null;
}

/** Totals for each metric by the hour. A metric that couldn't be read in full is left out. */
type Totals = ReadonlyMap<string, number[]>;

const reply = z.object({
  MetricDataResults: z.array(
    z.object({
      Id: z.string(),
      Timestamps: z.array(z.string()).default([]),
      Values: z.array(z.number()).default([]),
      StatusCode: z.string().optional(),
    }),
  ),
});
/** The same name can be in two regions, so the region is part of what tells metrics apart. */
const keyOf = (region: string, metric: Metric) => `${region} ${JSON.stringify(metric)}`;

export class Traffic {
  readonly #read: Read;
  readonly #now: () => number;
  readonly #recent = new Map<string, { at: number; totals: Promise<Totals> }>();

  constructor(read: Read, now: () => number = Date.now) {
    this.#read = read;
    this.#now = now;
  }

  /** Null for anything CloudWatch didn't answer in full, which is never shown as quiet. */
  async load(meters: Meter[]): Promise<(wanted: (Meter | null)[]) => Activity | null> {
    const byRegion = Map.groupBy(meters, ({ region }) => region);
    const batches = [...byRegion].flatMap(([region, own]) => {
      const metrics = own.flatMap(({ counts, failures }) => [...counts, ...(failures ?? [])]);
      return inGroups(metrics, mostPerCall).map((batch) => this.#batch(region, batch));
    });
    const settled = await Promise.allSettled(batches);
    const totals = new Map(
      settled.flatMap((item) => (item.status === 'fulfilled' ? [...item.value] : [])),
    );
    return (wanted) => addUp(wanted, totals);
  }

  #batch(region: string, metrics: Metric[]): Promise<Totals> {
    const now = this.#now();
    for (const [key, { at }] of this.#recent) {
      if (now - at >= reuseMs) this.#recent.delete(key);
    }
    const key = metrics.map((metric) => keyOf(region, metric)).join();
    const last = this.#recent.get(key);
    if (last) return last.totals;
    const totals = readTotals(this.#read, region, metrics, now);
    this.#recent.set(key, { at: now, totals });
    totals.catch(() => this.#recent.delete(key));
    return totals;
  }
}

async function readTotals(
  read: Read,
  region: string,
  metrics: Metric[],
  now: number,
): Promise<Totals> {
  const end = Math.floor(now / periodMs) * periodMs;
  const start = end - hoursShown * hourMs;
  const { MetricDataResults: results } = reply.parse(
    await read(region, 'cloudwatch get-metric-data', {
      StartTime: new Date(start).toISOString(),
      EndTime: new Date(end).toISOString(),
      MetricDataQueries: metrics.map(({ namespace, name, stat, dimensions }, index) => ({
        Id: `m${index}`,
        MetricStat: {
          Metric: {
            Namespace: namespace,
            MetricName: name,
            Dimensions: Object.entries(dimensions).map(([Name, Value]) => ({ Name, Value })),
          },
          Period: periodMs / 1000,
          Stat: stat,
        },
      })),
    }),
  );
  return new Map(
    metrics.flatMap((metric, index) => {
      // A long answer comes in several pieces, and only the last one says it is complete.
      const pieces = results.filter(({ Id }) => Id === `m${index}`);
      if (pieces.at(-1)?.StatusCode !== 'Complete') return [];
      const hours = Array.from({ length: hoursShown }, () => 0);
      for (const { Timestamps, Values } of pieces) {
        Timestamps.forEach((time, at) => {
          const hour = Math.floor((Date.parse(time) - start) / hourMs);
          if (hour in hours) hours[hour] = (hours[hour] ?? 0) + Math.round(Values[at] ?? 0);
        });
      }
      return [[keyOf(region, metric), hours] as const];
    }),
  );
}

/** One missing piece makes the whole unknown, since part of a total would look like a real one. */
function addUp(meters: (Meter | null)[], totals: Totals): Activity | null {
  const hours = Array.from({ length: hoursShown }, () => 0);
  let errors: number | null = 0;
  let unit: Activity['unit'] | null = null;
  for (const meter of meters) {
    if (!meter) return null;
    unit = meter.unit;
    for (const metric of meter.counts) {
      const found = totals.get(keyOf(meter.region, metric));
      if (!found) return null;
      found.forEach((count, hour) => (hours[hour] = (hours[hour] ?? 0) + count));
    }
    const failed = meter.failures?.map((metric) => totals.get(keyOf(meter.region, metric))) ?? [
      undefined,
    ];
    for (const found of failed) {
      errors = found && errors !== null ? errors + found.reduce((sum, n) => sum + n, 0) : null;
    }
  }
  return unit && { unit, hours, errors };
}

export function inGroups<T>(items: T[], most: number): T[][] {
  const count = Math.ceil(items.length / most);
  return Array.from({ length: count }, (_, index) => items.slice(index * most, (index + 1) * most));
}
