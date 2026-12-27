import { execFileSync } from 'node:child_process';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { findPrivateNames, readPrivateNames } from './private-names.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

/** Git gives the hook one line per branch: local ref, local commit, remote ref, remote commit. */
function newCommits(pushes: string): string[] {
  const commits = pushes.split('\n').flatMap((line) => {
    const [, local] = line.split(' ');
    if (!local || /^0+$/.test(local)) return [];
    return git('rev-list', local, '--not', '--remotes').split('\n').filter(Boolean);
  });
  return [...new Set(commits)];
}

async function main(): Promise<void> {
  const pushes = await text(process.stdin);
  const names = await readPrivateNames(root);
  const branches = findPrivateNames(pushes, names).map((name) => `"${name}" in a branch name`);
  const commits = newCommits(pushes).flatMap((commit) => {
    const content = git('show', '--format=%an%n%ae%n%B', '--text', '-m', commit);
    return findPrivateNames(content, names).map((name) => `"${name}" in ${commit.slice(0, 7)}`);
  });
  const problems = [...branches, ...commits];
  if (problems.length === 0) return;
  console.error('Push blocked. This repo is public, and these commits contain private names:');
  for (const problem of problems) console.error(`  ${problem}`);
  console.error('Remove them from the commits themselves, not only from the latest version.');
  process.exitCode = 1;
}

await main();
