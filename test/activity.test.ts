import { expect, it } from 'vitest';
import { activityText, busiestHour, mostSparks, sparksFor } from '../src/client/data/activity.ts';
import type { Activity } from '../src/model/schema.ts';

const activity = (
  unit: Activity['unit'],
  lastHour: number,
  errors: number | null = null,
): Activity => ({
  unit,
  hours: [...Array.from({ length: 23 }, () => 0), lastHour],
  errors,
});

it('says how much a service was used in plain words', () => {
  expect(activityText(activity('requests', 2039, 36))).toBe('2,039 requests · 36 failed');
  expect(activityText(activity('runs', 1, 0))).toBe('1 run');
  expect(activityText(activity('reads', 153_395))).toBe('153.4K reads');
  expect(activityText(activity('messages', 2))).toBe('2 messages');
  expect(activityText(activity('bytes', 3_436_875))).toBe('3.4 MB sent');
  expect(activityText(activity('bytes', 640))).toBe('640 bytes sent');
  expect(activityText(activity('runs', 0, 0))).toBe('No runs recorded');
  expect(busiestHour(activity('runs', 12)).text).toBe('Busiest hour: 12 runs');
});

it('shows more sparks for more use, and none when quiet or unmeasured', () => {
  const sparks = [0, 1, 10, 1000, 10_000_000].map((count) =>
    sparksFor({ activity: activity('requests', count) }),
  );
  expect(sparks).toEqual([0, 1, 2, 5, mostSparks]);
  expect(sparksFor({ activity: null })).toBe(0);
  const earlier = {
    ...activity('requests', 0),
    hours: [900, ...Array.from({ length: 23 }, () => 0)],
  };
  expect(sparksFor({ activity: earlier })).toBe(0);
});
