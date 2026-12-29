import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { protectWorkspace } from '../../scripts/private-names.ts';
import { ConfigError, loadWorkspace } from '../workspace/config.ts';
import { openWorkspace } from '../workspace/open.ts';
import { createApp } from './app.ts';
import { readOptions } from './options.ts';
import { builtPages, devPages } from './pages.ts';
import { defaultKeyFolder, KeyFile } from './terminals/key-file.ts';
import { Lock } from './terminals/lock.ts';
import { TerminalRoutes } from './terminals/routes.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

async function start(): Promise<void> {
  const { workspaceFolder, port, dev, address } = readOptions(process.argv.slice(2));
  if (workspaceFolder) await protectWorkspace(root, workspaceFolder);
  const config = await loadWorkspace(workspaceFolder ?? `${root}samples/workspace`);
  // The development server hands out source files and has had holes, so it never sits beside a shell.
  if (dev && address && config.terminals) {
    throw new ConfigError("--dev can't share terminals at an address. Leave out --dev.");
  }
  const workspace = openWorkspace(config);
  const file = new KeyFile(defaultKeyFolder());
  const terminals = new TerminalRoutes({
    terminals: workspace.terminals,
    lock: new Lock(file),
    file,
  });
  const server = createServer();
  const pages = dev ? await devPages(root, server, address) : await readBuild();
  server.on('request', createApp({ workspace, pages, terminals, address }));
  server.on('error', (error) => fail(`Could not start on port ${port}: ${error.message}`));
  server.listen(port, '127.0.0.1', () => {
    console.log(`Dev VR is showing "${config.name}" at http://localhost:${port}`);
    if (address) console.log(`It also answers signed-in people at https://${address}`);
  });
}

async function readBuild() {
  return builtPages(`${root}dist`).catch(() => {
    throw new ConfigError('The app is not built yet. Run "npm start", which builds it first.');
  });
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

start().catch((error: unknown) => {
  if (error instanceof ConfigError) return fail(error.message);
  throw error;
});
