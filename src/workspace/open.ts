import { Aws } from '../adapters/aws/cloud.ts';
import { GitHub } from '../adapters/github/code-host.ts';
import { GoogleCloud } from '../adapters/google-cloud/cloud.ts';
import { SampleCloud } from '../adapters/sample/cloud.ts';
import { SampleCodeHost } from '../adapters/sample/code-host.ts';
import { SampleTerminals } from '../adapters/sample/terminals.ts';
import { Tmux } from '../adapters/tmux/terminals.ts';
import type { CloudAdapter, CodeHostAdapter, TerminalAdapter } from '../model/adapters.ts';
import type { Connection, System } from '../model/schema.ts';
import { ConfigError, type WorkspaceConfig } from './config.ts';

export interface Workspace {
  id: string;
  name: string;
  codeHost: CodeHostAdapter;
  clouds: { id: string; adapter: CloudAdapter }[];
  /** Null when this workspace has no terminals. */
  terminals: TerminalAdapter | null;
  systems: System[];
  connections: Connection[];
  ships: WorkspaceConfig['ships'];
}

const codeHosts: Record<string, (settings: unknown) => CodeHostAdapter> = {
  sample: (settings) => SampleCodeHost.fromSettings(settings),
  github: (settings) => GitHub.fromSettings(settings),
};

const clouds: Record<string, (id: string, settings: unknown) => CloudAdapter> = {
  sample: (id, settings) => SampleCloud.fromSettings(id, settings),
  aws: (id, settings) => Aws.fromSettings(id, settings),
  'google-cloud': (id, settings) => GoogleCloud.fromSettings(id, settings),
};

const terminals: Record<string, (settings: unknown) => TerminalAdapter> = {
  sample: () => new SampleTerminals(),
  tmux: (settings) => Tmux.fromSettings(settings),
};

function pick<T>(adapters: Record<string, T>, name: string, kind: string): T {
  const adapter = Object.hasOwn(adapters, name) ? adapters[name] : undefined;
  if (adapter) return adapter;
  const known = Object.keys(adapters).join(', ');
  throw new ConfigError(`Unknown ${kind} adapter "${name}". Available: ${known}.`);
}

export function openWorkspace(config: WorkspaceConfig): Workspace {
  return {
    id: config.id,
    name: config.name,
    codeHost: pick(codeHosts, config.codeHost.adapter, 'code host')(config.codeHost.settings),
    clouds: config.clouds.map(({ id, adapter, settings }) => ({
      id,
      adapter: pick(clouds, adapter, 'cloud')(id, settings),
    })),
    terminals: config.terminals
      ? pick(terminals, config.terminals.adapter, 'terminal')(config.terminals.settings)
      : null,
    systems: config.systems,
    connections: config.connections,
    ships: config.ships,
  };
}
