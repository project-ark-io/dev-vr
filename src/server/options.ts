import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { ConfigError } from '../workspace/config.ts';

export interface Options {
  /** Null means the made-up workspace that comes with the app. */
  workspaceFolder: string | null;
  port: number;
  /** Serves the source files directly and offers the pretend headset. */
  dev: boolean;
}

export function readOptions(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: {
      workspace: { type: 'string' },
      port: { type: 'string', default: '5180' },
      dev: { type: 'boolean', default: false },
    },
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError('--port must be a number from 1 to 65535.');
  }
  return {
    workspaceFolder: values.workspace ? resolve(values.workspace) : null,
    port,
    dev: values.dev,
  };
}
