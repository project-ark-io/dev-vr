import type { Activity, Service } from '../../model/schema.ts';

const units: Record<Activity['unit'], [one: string, many: string]> = {
  requests: ['request', 'requests'],
  runs: ['run', 'runs'],
  reads: ['read', 'reads'],
  messages: ['message', 'messages'],
  bytes: ['data sent', 'data sent'],
};
/** Bytes come in far larger numbers than anything counted one by one. */
const bytesPerCount = 100_000;
export const mostSparks = 6;

const whole = new Intl.NumberFormat('en-US');
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const sizes = ['bytes', 'KB', 'MB', 'GB', 'TB'];

function amount(count: number, unit: Activity['unit']): string {
  if (unit !== 'bytes') {
    const number = count < 100_000 ? whole.format(count) : short.format(count);
    return `${number} ${units[unit][count === 1 ? 0 : 1]}`;
  }
  const step = Math.min(sizes.length - 1, count ? Math.floor(Math.log10(count) / 3) : 0);
  const size = count / 1000 ** step;
  return `${size < 10 && step ? size.toFixed(1) : Math.round(size)} ${sizes[step]} sent`;
}

const total = ({ hours }: Activity) => hours.reduce((sum, count) => sum + count, 0);

/** The last day in a few words. No records is not the same as knowing nothing happened. */
export function activityText(activity: Activity): string {
  const count = total(activity);
  if (count === 0) return `No ${units[activity.unit][1]} recorded`;
  const failed = activity.errors ? ` · ${whole.format(activity.errors)} failed` : '';
  return `${amount(count, activity.unit)}${failed}`;
}

export function busiestHour({ hours, unit }: Activity): { count: number; text: string } {
  const count = Math.max(...hours);
  return { count, text: `Busiest hour: ${amount(count, unit)}` };
}

/** How many sparks circle a service: none when the last hour was quiet, then one more per step up. */
export function sparksFor({ activity }: Pick<Service, 'activity'>): number {
  if (!activity) return 0;
  const lastHour = (activity.hours.at(-1) ?? 0) / (activity.unit === 'bytes' ? bytesPerCount : 1);
  if (lastHour <= 0) return 0;
  return Math.max(1, Math.min(mostSparks, 1 + Math.floor(Math.log10(lastHour) * 1.5)));
}
