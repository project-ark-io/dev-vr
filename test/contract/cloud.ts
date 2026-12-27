import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { CloudAdapter } from '../../src/model/adapters.ts';
import { connectionSchema, serviceSchema } from '../../src/model/schema.ts';

/** Every cloud adapter must pass these. */
export function cloudContract(name: string, open: () => CloudAdapter): void {
  describe(`${name} cloud`, () => {
    it('lists services in the general format, with unique IDs', async () => {
      const services = z.array(serviceSchema).parse(await open().listServices());
      expect(services.length).toBeGreaterThan(0);
      expect(new Set(services.map((service) => service.id)).size).toBe(services.length);
    });

    it('connects only services that it lists', async () => {
      const adapter = open();
      const ids = (await adapter.listServices()).map((service) => service.id);
      for (const { from, to } of z.array(connectionSchema).parse(await adapter.listConnections())) {
        expect(ids).toContain(from);
        expect(ids).toContain(to);
      }
    });
  });
}
