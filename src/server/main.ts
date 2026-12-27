import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { protectWorkspace } from '../../scripts/private-names.ts';
import { ConfigError, loadWorkspace } from '../workspace/config.ts';
import { openWorkspace } from '../workspace/open.ts';
import { createApp } from './app.ts';
import { readOptions } from './options.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

async function start(): Promise<void> {
  const { workspaceFolder, port } = readOptions(process.argv.slice(2));
  if (workspaceFolder) await protectWorkspace(root, workspaceFolder);
  const config = await loadWorkspace(workspaceFolder ?? `${root}samples/workspace`);
  const app = createApp(openWorkspace(config), (_request, response) => {
    response.writeHead(404).end('The VR space is not built yet. Try /api/workspace');
  });
  const server = createServer(app);
  server.on('error', (error) => fail(`Could not start on port ${port}: ${error.message}`));
  server.listen(port, '127.0.0.1', () => {
    console.log(`Dev VR is showing "${config.name}" at http://localhost:${port}`);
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
