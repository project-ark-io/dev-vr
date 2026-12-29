import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SampleTerminals } from '../src/adapters/sample/terminals.ts';
import { readLines } from '../src/adapters/tmux/colors.ts';
import { Tmux } from '../src/adapters/tmux/terminals.ts';
import { terminalContract } from './contract/terminals.ts';

terminalContract('sample', () => new SampleTerminals());

const hasTmux = (() => {
  try {
    return Boolean(execFileSync('tmux', ['-V']));
  } catch {
    return false;
  }
})();

/** Its own tmux server, so nobody's real terminals are touched. */
const socket = `dev-vr-test-${process.pid}`;
const tmux = (...args: string[]) =>
  execFileSync('tmux', ['-L', socket, '-f', '/dev/null', ...args], { encoding: 'utf8' });

describe.skipIf(!hasTmux)('with a real tmux', () => {
  // cat only repeats what it is sent.
  beforeAll(() => void tmux('new-session', '-d', '-x', '70', '-y', '20', '-s', 'test', 'cat'));
  afterAll(() => void tmux('kill-server'));

  terminalContract('tmux', () => new Tmux(socket));

  it('leaves the size alone and stops scrolling back before it types', async () => {
    const adapter = new Tmux(socket);
    const [terminal] = await adapter.listTerminals();
    if (!terminal) throw new Error('No terminal');
    tmux('copy-mode', '-t', terminal.id);
    expect(await adapter.send(terminal.id, { text: 'after scrolling', key: 'enter' })).toBe(true);
    const shown = async () => JSON.stringify((await adapter.readScreen(terminal.id))?.lines);
    await expect.poll(shown).toContain('after scrolling');
    expect(await adapter.readScreen(terminal.id)).toMatchObject({ columns: 70, rows: 20 });
  });
});

describe('tmux', () => {
  it('has nothing to show when tmux is not running', async () => {
    const adapter = new Tmux(undefined, async () => {
      throw Object.assign(new Error('failed'), { stderr: 'no server running on /tmp/x' });
    });
    expect(await adapter.listTerminals()).toEqual([]);
  });

  it('shows only the repo name from an address that holds a password', async () => {
    const adapter = new Tmux(undefined, async (program, args) => {
      if (program === 'tmux') return '%1\twork:1.0\tzsh\t/work/shop\n';
      return args.includes('remote') ? 'https://me:hunter2@example.com/team/shop.git\n' : 'main\n';
    });
    expect(await adapter.listTerminals()).toEqual([
      {
        id: '%1',
        name: 'work:1.0',
        program: 'zsh',
        folder: '/work/shop',
        repo: 'shop',
        branch: 'main',
      },
    ]);
  });
});

describe('terminal colors', () => {
  const plain = { ink: null, paper: null };

  it('reads styles, across lines and in every form', () => {
    const [first, second] = readLines('a\x1b[31mb\x1b[38;5;196mc\x1b[48;2;1;2;3md\ne\x1b[0mf');
    expect(first).toEqual([
      { text: 'a', ...plain },
      { text: 'b', ink: '#ff8f7a', paper: null },
      { text: 'c', ink: '#ff0000', paper: null },
      { text: 'd', ink: '#ff0000', paper: '#010203' },
    ]);
    expect(second).toEqual([
      { text: 'e', ink: '#ff0000', paper: '#010203' },
      { text: 'f', ...plain },
    ]);
  });

  it('drops every other escape and control character', () => {
    const text = '\x1b]0;title\x07a\x1b[2J\x1b[?25hb\x1b]8;;http://x\x1b\\c\x07\x1b(B\r';
    const joined = readLines(text)
      .flat()
      .map((span) => span.text)
      .join('');
    expect(joined).not.toMatch(/\p{Cc}/u);
    expect(joined.startsWith('abc')).toBe(true);
  });
});
