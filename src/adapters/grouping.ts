import { z } from 'zod';
import { serviceSchema, type Activity, type Service } from '../model/schema.ts';

/** One thing running in a cloud, before it is grouped into a service on the map. */
export interface Resource {
  name: string;
  /** Where it runs, for a cloud that can hold the same name in two places. */
  place?: string;
  health: Service['health'];
  updatedAt: string | null;
  version: string | null;
}

/** Each entry is one service on the map. It takes the resources whose whole name matches. */
export function entriesOf<Type extends string>(types: readonly [Type, ...Type[]]) {
  return z.array(
    z.strictObject({
      id: z.string().min(1),
      name: z.string().min(1),
      group: z.string().min(1),
      type: z.enum(types),
      match: z.string().default('.*'),
    }),
  );
}

interface Entry<Type> {
  id: string;
  name: string;
  group: string | null;
  type: Type;
}

export interface Grouping<Type extends string, Found extends Resource> {
  cloudId: string;
  environment: string;
  entries: (Entry<Type> & { match: string })[];
  products: Record<Type, { label: string; kind: Service['kind'] }>;
  /** Types never shown unless an entry asks for them. */
  quiet: readonly Type[];
  activityOf: (type: Type, resources: Found[]) => Activity | null;
}

/** Turns what a cloud holds into services. Every cloud uses this, so the same rules apply to all. */
export function groupServices<Type extends string, Found extends Resource>(
  found: ReadonlyMap<Type, Found[]>,
  grouping: Grouping<Type, Found>,
): Service[] {
  const left = new Map(found);
  const listed = grouping.entries.flatMap((entry) => {
    const all = left.get(entry.type) ?? [];
    const matches = new RegExp(`^(?:${entry.match})$`);
    const mine = all.filter(({ name }) => matches.test(name));
    left.set(
      entry.type,
      all.filter((item) => !mine.includes(item)),
    );
    return mine.length ? [toService(entry, mine, grouping)] : [];
  });
  // Shows what no entry matched, so something new in the cloud is noticed, not hidden.
  const others = [...left].flatMap(([type, resources]) => {
    if (grouping.quiet.includes(type) || resources.length === 0) return [];
    const name = `Other ${grouping.products[type].label}`;
    const entry = { id: `${grouping.cloudId}/other-${type}`, name, group: null, type };
    return [toService(entry, resources, grouping)];
  });
  return [...listed, ...others];
}

function toService<Type extends string, Found extends Resource>(
  { id, name, group, type }: Entry<Type>,
  resources: Found[],
  { cloudId, environment, products, activityOf }: Grouping<Type, Found>,
): Service {
  const newest = resources.toSorted((a, b) =>
    (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  )[0];
  const worst = (['down', 'degraded', 'unknown'] as const).find((health) =>
    resources.some((resource) => resource.health === health),
  );
  const many = resources.length > 1;
  const places = [...new Set(resources.flatMap(({ place }) => place ?? []))].sort();
  return serviceSchema.parse({
    id,
    name,
    kind: products[type].kind,
    cloudId,
    environment,
    group,
    health: worst ?? 'healthy',
    updatedAt: newest?.updatedAt ?? null,
    // Many pieces can run different versions, so only a single one can name its own.
    version: many ? null : (newest?.version ?? null),
    parts: many ? partNames(resources) : [],
    activity: activityOf(type, resources),
    details: [
      { label: 'Product', value: products[type].label },
      ...(places.length ? [{ label: 'Runs in', value: places.join(', ') }] : []),
      ...(many ? [{ label: 'Contains', value: String(resources.length) }] : []),
    ],
  });
}

/** Adds the place only to names that would otherwise appear twice. */
function partNames(resources: Resource[]): string[] {
  const names = resources.map(({ name }) => name);
  return resources
    .map(({ name, place }) => {
      const repeated = names.indexOf(name) !== names.lastIndexOf(name);
      return repeated && place ? `${name} (${place})` : name;
    })
    .sort();
}
