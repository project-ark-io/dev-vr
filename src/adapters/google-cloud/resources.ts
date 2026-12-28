import { z } from 'zod';
import type { Service } from '../../model/schema.ts';

/** One thing running in a project, before it is grouped into a service on the map. */
export interface Resource {
  name: string;
  health: Service['health'];
  updatedAt: string | null;
  version: string | null;
}

export type Read = (url: string) => Promise<unknown>;

const labels = z.record(z.string(), z.string()).default({});
const last = (path: string) => path.split('/').at(-1) ?? path;
const functions = z.object({
  functions: z
    .array(z.object({ name: z.string(), state: z.string(), updateTime: z.string(), labels }))
    .default([]),
  nextPageToken: z.string().optional(),
});
const runServices = z.object({
  services: z
    .array(
      z.object({
        name: z.string(),
        updateTime: z.string(),
        labels,
        terminalCondition: z.object({ state: z.string() }).optional(),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});
const states: Record<string, Service['health']> = {
  ACTIVE: 'healthy',
  CONDITION_SUCCEEDED: 'healthy',
  SERVING: 'healthy',
  FAILED: 'down',
  CONDITION_FAILED: 'down',
  STOPPED: 'down',
  UNKNOWN: 'unknown',
};
const healthOf = (state = ''): Service['health'] => states[state] ?? 'unknown';
const time = (value: string | undefined) => (value ? new Date(value).toISOString() : null);

/** Reads each kind of resource. Every call is a GET, so nothing can be changed from here. */
export const readers = {
  async functions(project: string, read: Read): Promise<Resource[]> {
    const url = `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/-/functions`;
    const items = await pages(url, read, functions, (page) => page.functions);
    return items.map(({ name, state, updateTime, labels }) => ({
      name: last(name),
      health: healthOf(state),
      updatedAt: time(updateTime),
      version: versionIn(labels),
    }));
  },
  async run(project: string, read: Read): Promise<Resource[]> {
    const url = `https://run.googleapis.com/v2/projects/${project}/locations/-/services`;
    const items = await pages(url, read, runServices, (page) => page.services);
    // Newer functions run on Cloud Run too. They are already listed as functions.
    const own = items.filter(({ labels }) => !('firebase-functions-hash' in labels));
    return own.map(({ name, updateTime, labels, terminalCondition }) => ({
      name: last(name),
      health: healthOf(terminalCondition?.state),
      updatedAt: time(updateTime),
      version: versionIn(labels),
    }));
  },
  async hosting(project: string, read: Read): Promise<Resource[]> {
    const url = 'https://firebasehosting.googleapis.com/v1beta1';
    const { sites } = z
      .object({ sites: z.array(z.object({ name: z.string() })).default([]) })
      .parse(await read(`${url}/projects/${project}/sites?pageSize=100`));
    const releases = z.object({
      releases: z.array(z.object({ releaseTime: z.string() })).default([]),
    });
    return Promise.all(
      sites.map(async ({ name }) => {
        const site = last(name);
        const reply = releases.parse(await read(`${url}/sites/${site}/releases?pageSize=1`));
        return unmeasured(site, reply.releases[0]?.releaseTime);
      }),
    );
  },
  async 'app-engine'(project: string, read: Read): Promise<Resource[]> {
    const url = `https://appengine.googleapis.com/v1/apps/${project}/services`;
    const { services } = z
      .object({ services: z.array(z.object({ id: z.string() })).default([]) })
      .parse(await read(url));
    const versions = z.object({
      versions: z
        .array(z.object({ createTime: z.string(), servingStatus: z.string() }))
        .default([]),
    });
    return Promise.all(
      services.map(async ({ id }) => {
        const reply = versions.parse(await read(`${url}/${id}/versions?pageSize=200`));
        const newest = reply.versions.toSorted((a, b) =>
          b.createTime.localeCompare(a.createTime),
        )[0];
        const resource = unmeasured(id, newest?.createTime);
        return { ...resource, health: healthOf(newest?.servingStatus) };
      }),
    );
  },
  async firestore(project: string, read: Read): Promise<Resource[]> {
    const { databases } = z
      .object({ databases: z.array(z.object({ name: z.string() })).default([]) })
      .parse(await read(`https://firestore.googleapis.com/v1/projects/${project}/databases`));
    const rules = z
      .object({
        releases: z.array(z.object({ name: z.string(), updateTime: z.string() })).default([]),
      })
      .parse(await read(`https://firebaserules.googleapis.com/v1/projects/${project}/releases`));
    // What ships to a database is its access rules, so their time is the one that matters.
    return databases.map(({ name }) => {
      const id = last(name);
      const release = `cloud.firestore${id === '(default)' ? '' : `/${id}`}`;
      const found = rules.releases.find((item) => item.name.endsWith(`/releases/${release}`));
      return unmeasured(id, found?.updateTime);
    });
  },
  async storage(project: string, read: Read): Promise<Resource[]> {
    const { items } = z
      .object({ items: z.array(z.object({ name: z.string() })).default([]) })
      .parse(await read(`https://storage.googleapis.com/storage/v1/b?project=${project}`));
    return items.map(({ name }) => unmeasured(name, undefined));
  },
} satisfies Record<string, (project: string, read: Read) => Promise<Resource[]>>;

export type ResourceType = keyof typeof readers;

/** These don't report health, so it stays unknown instead of being assumed. */
const unmeasured = (name: string, updated: string | undefined): Resource => ({
  name,
  health: 'unknown',
  updatedAt: time(updated),
  version: null,
});

function versionIn(labels: Record<string, string>): string | null {
  const commit = labels['source-commit'] ?? labels['commit-sha'];
  return commit && /^[0-9a-f]{7,40}$/.test(commit) ? commit : null;
}

async function pages<Page extends { nextPageToken?: string | undefined }, Item>(
  url: string,
  read: Read,
  schema: z.ZodType<Page>,
  itemsIn: (page: Page) => Item[],
): Promise<Item[]> {
  const items: Item[] = [];
  let token = '';
  do {
    const page = schema.parse(
      await read(`${url}?pageSize=200&pageToken=${encodeURIComponent(token)}`),
    );
    items.push(...itemsIn(page));
    token = page.nextPageToken ?? '';
  } while (token);
  return items;
}
