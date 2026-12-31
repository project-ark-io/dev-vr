import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveTyping } from '../src/client/terminals/live.ts';
import { pasteable, strokeOf, type KeyPress } from '../src/client/terminals/strokes.ts';
import type { Stroke } from '../src/model/schema.ts';
import { LiveLog } from '../src/server/terminals/live-log.ts';

const pressed = (key: string, more: Partial<KeyPress> & { altGraph?: boolean } = {}) => {
  const { altGraph = false, ...rest } = more;
  const held = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  const getModifierState = (name: string) => name === 'AltGraph' && altGraph;
  return strokeOf({ key, code: '', ...held, getModifierState, ...rest });
};

describe('a key press', () => {
  it('is text, or a key with what is held', () => {
    expect(pressed('A', { shiftKey: true })).toEqual({ text: 'A' });
    expect(pressed('é')).toEqual({ text: 'é' });
    expect(pressed('Enter')).toEqual({ press: 'enter', held: [] });
    expect(pressed('Tab', { shiftKey: true })).toEqual({ press: 'tab', held: ['shift'] });
    expect(pressed('C', { ctrlKey: true, shiftKey: true })).toEqual({ press: 'c', held: ['ctrl'] });
    expect(pressed('F5')).toEqual({ press: 'f5', held: [] });
  });

  it('reads Option on a Mac as Alt, but AltGr as the character it makes', () => {
    const option = { altKey: true, code: 'KeyB' };
    expect(pressed('∫', option)).toEqual({ press: 'b', held: ['alt'] });
    expect(pressed('ı', { ...option, shiftKey: true })).toEqual({ press: 'B', held: ['alt'] });
    const right = { ctrlKey: true, altKey: true, altGraph: true, code: 'KeyQ' };
    expect(pressed('@', right)).toEqual({ text: '@' });
  });

  it("leaves the browser's own keys alone", () => {
    expect(pressed('v', { metaKey: true })).toBeNull();
    expect(pressed('V', { ctrlKey: true, shiftKey: true, code: 'KeyV' })).toBeNull();
    for (const key of ['Shift', 'Dead', 'Process', 'MediaPlayPause']) {
      expect(pressed(key), key).toBeNull();
    }
  });
});

it('pastes one line only', () => {
  expect(pasteable('npm test\n')).toBe('npm test');
  for (const text of ['', '\n', 'ls\nrm', 'a\rb', '\u001b[A', 'a'.repeat(4001)]) {
    expect(pasteable(text)).toBeNull();
  }
});

describe('live typing', () => {
  const open = () => {
    const sent: { id: string; strokes: Stroke[]; done: () => void; fail: () => void }[] = [];
    const failed = vi.fn();
    const live = new LiveTyping({
      send: (id, strokes) =>
        new Promise((done, reject) => {
          sent.push({ id, strokes, done, fail: () => reject(new Error('lost')) });
        }),
      changed: () => {},
      failed,
    });
    const settle = () => new Promise((resolve) => setTimeout(resolve));
    return { live, sent, failed, settle };
  };

  it('keeps keys in order by sending one batch at a time', async () => {
    const { live, sent, settle } = open();
    live.press({ text: 'too early' });
    live.start('a');
    for (const text of 'lsx') live.press({ text });
    live.press({ press: 'enter', held: [] });
    expect(sent.map(({ strokes }) => strokes)).toEqual([[{ text: 'l' }]]);
    sent[0]?.done();
    await settle();
    expect(sent[1]?.strokes).toEqual([{ text: 'sx' }, { press: 'enter', held: [] }]);
  });

  it('stops and drops the rest when a send is lost, and never repeats it', async () => {
    const { live, sent, failed, settle } = open();
    live.start('a');
    for (const text of 'yes') live.press({ text });
    sent[0]?.fail();
    await settle();
    expect(live.id).toBeNull();
    expect(failed).toHaveBeenCalledOnce();
    expect(sent).toHaveLength(1);
  });

  it('sends keys to the terminal they were typed in', async () => {
    const { live, sent, settle } = open();
    live.start('a');
    live.press({ text: '1' });
    live.stop();
    live.start('b');
    live.press({ text: '2' });
    sent[0]?.done();
    await settle();
    expect(sent.map(({ id, strokes }) => [id, strokes])).toEqual([
      ['a', [{ text: '1' }]],
      ['b', [{ text: '2' }]],
    ]);
  });
});

describe('the record of live typing', () => {
  afterEach(() => void vi.useRealTimers());

  it('has one line when it starts and one after a quiet minute', () => {
    vi.useFakeTimers();
    const lines: string[] = [];
    const log = new LiveLog((user, event) => lines.push(`${user} ${event}`));
    log.add('me', 'shell', 2);
    vi.advanceTimersByTime(59_000);
    log.add('me', 'shell', 3);
    vi.advanceTimersByTime(59_000);
    expect(lines).toEqual(['me started live typing in "shell"']);
    vi.advanceTimersByTime(1000);
    expect(lines[1]).toBe('me stopped live typing in "shell" a minute ago, after 5 steps');
  });
});
