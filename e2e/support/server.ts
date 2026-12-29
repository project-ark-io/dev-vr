import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** One development server for every browser test, with its own empty passkey folder. */
export async function setup(): Promise<() => void> {
  const folder = mkdtempSync(join(tmpdir(), 'dev-vr-keys-'));
  process.env['DEV_VR_KEYS'] = folder;
  const server = spawn('node', ['src/server/main.ts', '--dev', '--port', '5191']);
  await new Promise<void>((ready, reject) => {
    server.stdout.once('data', () => ready());
    server.once('exit', () => reject(new Error('The server did not start')));
  });
  return () => {
    server.kill();
    rmSync(folder, { recursive: true, force: true });
  };
}
