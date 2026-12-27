import { z } from 'zod';
import type { CloudAdapter } from '../../model/adapters.ts';
import { connectionSchema, serviceSchema } from '../../model/schema.ts';
import type { Connection, Service } from '../../model/schema.ts';
import { parseSettings } from '../../workspace/config.ts';

const settingsSchema = z.strictObject({
  services: z.array(serviceSchema.omit({ cloudId: true })),
  connections: z.array(connectionSchema),
});

type Settings = z.infer<typeof settingsSchema>;

export class SampleCloud implements CloudAdapter {
  readonly #id: string;
  readonly #settings: Settings;

  constructor(id: string, settings: Settings) {
    this.#id = id;
    this.#settings = settings;
  }

  static fromSettings(id: string, settings: unknown): SampleCloud {
    return new SampleCloud(id, parseSettings(settingsSchema, settings, `Settings for cloud ${id}`));
  }

  async listServices(): Promise<Service[]> {
    return this.#settings.services.map((service) => ({ ...service, cloudId: this.#id }));
  }

  async listConnections(): Promise<Connection[]> {
    return this.#settings.connections;
  }
}
