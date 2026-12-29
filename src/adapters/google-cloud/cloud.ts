import { z } from 'zod';
import type { CloudAdapter } from '../../model/adapters.ts';
import { serviceSchema, type Connection, type Service } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';
import { run } from '../command.ts';
import { readActivity, type ActivityOf } from './activity.ts';
import { readers, type Read, type Resource, type ResourceType } from './resources.ts';

const types = Object.keys(readers) as [ResourceType, ...ResourceType[]];
const products: Record<ResourceType, { label: string; kind: Service['kind'] }> = {
  functions: { label: 'Cloud Functions', kind: 'function' },
  run: { label: 'Cloud Run', kind: 'compute' },
  hosting: { label: 'Firebase Hosting', kind: 'website' },
  'app-engine': { label: 'App Engine', kind: 'compute' },
  firestore: { label: 'Firestore', kind: 'database' },
  storage: { label: 'Cloud Storage', kind: 'storage' },
};

const settingsSchema = z.strictObject({
  project: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  environment: z.string().min(1),
  /** Each entry is one service on the map. It takes the resources whose whole name matches. */
  services: z.array(
    z.strictObject({
      id: z.string().min(1),
      name: z.string().min(1),
      group: z.string().min(1),
      type: z.enum(types),
      match: z.string().default('.*'),
    }),
  ),
  connections: serviceConnections(),
});
type Settings = z.infer<typeof settingsSchema>;

function serviceConnections() {
  return z.array(z.strictObject({ from: z.string(), to: z.string() })).default([]);
}

/** Reads one Google Cloud project with the account signed in to `gcloud`. */
export class GoogleCloud implements CloudAdapter {
  readonly #id: string;
  readonly #settings: Settings;
  readonly #read: Read;

  constructor(id: string, settings: Settings, read: Read = reader(settings.project)) {
    this.#id = id;
    this.#settings = settings;
    this.#read = read;
  }

  static fromSettings(id: string, settings: unknown, read?: Read): GoogleCloud {
    const parsed = parseSettings(settingsSchema, settings, `Settings for cloud ${id}`);
    return new GoogleCloud(id, parsed, read);
  }

  async listServices(): Promise<Service[]> {
    const { project, services } = this.#settings;
    const used = [...new Set(services.map(({ type }) => type))];
    const [found, activity] = await Promise.all([
      byType(used, (type) => readers[type](project, this.#read)),
      byType(used, (type) => readActivity(project, type, this.#read)),
    ]);
    const listed = services.flatMap((entry) => {
      const all = found.get(entry.type) ?? [];
      const matches = new RegExp(`^(?:${entry.match})$`);
      const mine = all.filter(({ name }) => matches.test(name));
      found.set(
        entry.type,
        all.filter((item) => !mine.includes(item)),
      );
      return mine.length ? [this.#service(entry, mine, activity.get(entry.type))] : [];
    });
    return [...listed, ...this.#leftovers(found, activity)];
  }

  async listConnections(): Promise<Connection[]> {
    return this.#settings.connections;
  }

  /** Shows what no entry matched, so something new in the cloud is noticed, not hidden. */
  #leftovers(
    found: Map<ResourceType, Resource[]>,
    activity: Map<ResourceType, ActivityOf>,
  ): Service[] {
    return [...found].flatMap(([type, resources]) => {
      if (type === 'storage' || resources.length === 0) return [];
      const name = `Other ${products[type].label}`;
      const entry = { id: `${this.#id}/other-${type}`, name, group: null, type };
      return [this.#service(entry, resources, activity.get(type))];
    });
  }

  #service(
    {
      id,
      name,
      group,
      type,
    }: { id: string; name: string; group: string | null; type: ResourceType },
    resources: Resource[],
    activityOf: ActivityOf | undefined,
  ): Service {
    const newest = resources.toSorted((a, b) =>
      (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
    )[0];
    const worst = (['down', 'unknown'] as const).find((health) =>
      resources.some((resource) => resource.health === health),
    );
    const many = resources.length > 1;
    return serviceSchema.parse({
      id,
      name,
      kind: products[type].kind,
      cloudId: this.#id,
      environment: this.#settings.environment,
      group,
      health: worst ?? 'healthy',
      updatedAt: newest?.updatedAt ?? null,
      // Many pieces can run different versions, so only a single one can name its own.
      version: many ? null : (newest?.version ?? null),
      parts: many ? resources.map((resource) => resource.name).sort() : [],
      activity: activityOf?.(resources.map((resource) => resource.name)) ?? null,
      details: [
        { label: 'Product', value: products[type].label },
        ...(many ? [{ label: 'Contains', value: String(resources.length) }] : []),
      ],
    });
  }
}

async function byType<T>(types: ResourceType[], read: (type: ResourceType) => Promise<T>) {
  return new Map(await Promise.all(types.map(async (type) => [type, await read(type)] as const)));
}

/** Gets a short-lived token from `gcloud` and keeps it only in memory. */
function reader(project: string): Read {
  let token: { value: Promise<string>; until: number } | null = null;
  return async (url) => {
    if (!token || Date.now() > token.until) {
      const value = run('gcloud', ['auth', 'print-access-token']).then((text) => text.trim());
      token = { value, until: Date.now() + 5 * 60_000 };
      value.catch(() => (token = null));
    }
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${await token.value}`, 'x-goog-user-project': project },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Google Cloud answered ${response.status}`);
    return response.json();
  };
}
