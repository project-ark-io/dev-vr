import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { connectionSchema, systemSchema } from '../model/schema.ts';

/** Each adapter checks its own settings, so this file never learns what any adapter needs. */
const source = z.strictObject({
  adapter: z.string().min(1),
  settings: z.record(z.string(), z.unknown()),
});

export const workspaceSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and dashes'),
  name: z.string().min(1),
  codeHost: source,
  clouds: z.array(source.extend({ id: z.string().min(1) })),
  /** Leave out to have no terminals at all. */
  terminals: source.optional(),
  systems: z.array(systemSchema).default([]),
  /** Connections no cloud reports, such as from one cloud to another. */
  connections: z.array(connectionSchema).default([]),
  /** Which services each repo ships to, and the pipeline that ships it if there is one. */
  ships: z
    .array(
      z.strictObject({
        repoId: z.string().min(1),
        serviceIds: z.array(z.string().min(1)).min(1),
        pipeline: z.string().min(1).optional(),
        /** The only folder these services are built from, when that is certain. */
        folder: z.string().min(1).optional(),
      }),
    )
    .default([]),
});

export type WorkspaceConfig = z.infer<typeof workspaceSchema>;

export class ConfigError extends Error {}

export function parseSettings<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ConfigError(`${where} is not valid.\n${z.prettifyError(result.error)}`);
}

export async function loadWorkspace(folder: string): Promise<WorkspaceConfig> {
  const file = join(folder, 'workspace.json');
  const text = await readFile(file, 'utf8').catch(() => {
    throw new ConfigError(`Could not read ${file}. Point --workspace at a folder that has one.`);
  });
  return parseSettings(workspaceSchema, parseJson(text, file), file);
}

function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ConfigError(`${file} is not valid JSON.`);
  }
}
