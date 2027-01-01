import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SampleTerminals } from '../src/adapters/sample/terminals.ts';
import { readLines } from '../src/adapters/tmux/colors.ts';
import { keyName } from '../src/adapters/tmux/keys.ts';
import { Tmux } from '../src/adapters/tmux/terminals.ts';
import { namedKey, type Stroke } from '../src/model/schema.ts';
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

describe.skipIf(!hasTmux)('keys in a real tmux', () => {
  const keys = `${socket}-keys`;
  const run = (...args: string[]) =>
    execFileSync('tmux', ['-L', keys, '-f', '/dev/null', ...args], { encoding: 'utf8' });
  const adapter = new Tmux(keys);
  let id = '';
  // Shows every byte it gets, with ^[ for Escape.
  beforeAll(async () => {
    const show = 'stty raw -echo; echo ready; cat -v';
    run('new-session', '-d', '-x', '200', '-y', '50', '-s', 'keys', show);
    id = (await adapter.listTerminals())[0]?.id ?? '';
    // A busy computer can take a while to start a shell.
    const ready = () => expect(run('capture-pane', '-p', '-t', id)).toContain('ready');
    await vi.waitFor(ready, 5000);
  });
  afterAll(() => void run('kill-server'));
  const shown = async (strokes: Stroke[]) => {
    run('send-keys', '-t', id, '-l', '--', '<');
    await adapter.press(id, [...strokes, { text: '>' }]);
    const screen = () => run('capture-pane', '-p', '-J', '-t', id).trimEnd();
    await expect.poll(screen).toMatch(/>$/);
    return screen().split('<').at(-1)?.slice(0, -1);
  };

  it('sends what a program expects', async () => {
    const press = (name: string, ...held: ('ctrl' | 'alt' | 'shift')[]) =>
      ({ press: name, held }) as Stroke;
    for (const [stroke, bytes] of [
      [press('c', 'ctrl'), '^C'],
      [press(' ', 'ctrl'), '^@'],
      [press('b', 'alt'), '^[b'],
      [press(';', 'alt'), '^[;'],
      [press('escape'), '^['],
      [press('tab', 'shift'), '^[[Z'],
      [press('enter'), '^M'],
      [press('enter', 'shift'), '^[^M'],
      [press('backspace', 'ctrl'), '^?'],
      [press('left', 'ctrl', 'shift'), '^[[1;6D'],
      [press('page-up'), '^[[5~'],
      [press('f12'), '^[[24~'],
    ] as const) {
      expect(await shown([stroke]), JSON.stringify(stroke)).toBe(bytes);
    }
  });

  it("never types a key's name", async () => {
    const characters = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index));
    const held = [[], ['ctrl'], ['alt'], ['shift'], ['ctrl', 'alt'], ['ctrl', 'shift']] as const;
    const names = [...namedKey.options, ...characters].flatMap((press) =>
      held.map((keys) => keyName({ press, held: [...keys] })),
    );
    // tmux types these out, which shows that the check below would notice.
    const wrong = ['C-BSpace', 'NoSuchKey'];
    const unique = [...new Set([...wrong, ...names])].filter(
      (name) => name.length > 1 && name !== '\\;',
    );
    // Many keys in one go, because starting tmux for each would be slow.
    for (let start = 0; start < unique.length; start += 100) {
      const some = unique.slice(start, start + 100);
      run('send-keys', '-t', id, ...some.flatMap((name) => ['<>', name]), `<>end${start}`);
      const screen = () => run('capture-pane', '-p', '-J', '-S', '-', '-t', id);
      await expect.poll(screen).toContain(`<>end${start}`);
    }
    const shownKeys = run('capture-pane', '-p', '-J', '-S', '-', '-t', id).split('<>');
    const typed = unique.filter((name) => shownKeys.includes(name.replace('\\;', ';')));
    expect(typed).toEqual(wrong);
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
