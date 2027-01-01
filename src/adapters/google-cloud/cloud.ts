import { z } from 'zod';
import type { CloudAdapter } from '../../model/adapters.ts';
import type { Connection, Service } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';
import { run } from '../command.ts';
import { entriesOf, groupServices } from '../grouping.ts';
import { readActivity } from './activity.ts';
import { readers, type Read, type ResourceType } from './resources.ts';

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
  services: entriesOf(types),
  connections: z.array(z.strictObject({ from: z.string(), to: z.string() })).default([]),
});
type Settings = z.infer<typeof settingsSchema>;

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
    const { project, environment, services: entries } = this.#settings;
    const used = [...new Set(entries.map(({ type }) => type))];
    const [found, activity] = await Promise.all([
      byType(used, (type) => readers[type](project, this.#read)),
      byType(used, (type) => readActivity(project, type, this.#read)),
    ]);
    return groupServices(found, {
      cloudId: this.#id,
      environment,
      entries,
      products,
      quiet: ['storage'],
      activityOf: (type, resources) =>
        activity.get(type)?.(resources.map(({ name }) => name)) ?? null,
    });
  }

  async listConnections(): Promise<Connection[]> {
    return this.#settings.connections;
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
