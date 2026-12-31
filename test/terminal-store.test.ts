import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Refused, type TerminalCalls } from '../src/client/terminals/calls.ts';
import { TerminalStore } from '../src/client/terminals/store.ts';

const collect = vi.fn<TerminalCalls['collect']>();
const stopAsking = vi.fn(async () => {});
let open = false;
const calls: TerminalCalls = {
  lock: async () => ({ offered: true, ready: true, open }),
  unlock: async () => {},
  addPasskey: async () => {},
  ask: async () => ({ number: '4821', secret: 'secret' }),
  collect,
  stopAsking,
  approve: async () => {},
  close: async () => {},
  list: async () => ({ terminals: [] }),
  screen: () => new Promise(() => {}),
  send: async () => {},
  press: async () => {},
};
let store: TerminalStore;

beforeEach(() => {
  vi.useFakeTimers();
  open = false;
  collect.mockReset();
  stopAsking.mockClear();
  store = new TerminalStore(calls);
});
afterEach(() => void vi.useRealTimers());

it('waits for the phone, through a lost connection', async () => {
  const asked = store.ask();
  await vi.advanceTimersByTimeAsync(0);
  expect(store.asking).toBe('4821');
  collect.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce({ open: false });
  await vi.advanceTimersByTimeAsync(3000);
  expect(store.asking).toBe('4821');
  open = true;
  collect.mockResolvedValueOnce({ open: true });
  await vi.advanceTimersByTimeAsync(1500);
  expect(await asked).toBe(true);
  expect(store.asking).toBeNull();
});

it('stops when the server says it is over, or when told to', async () => {
  const late = store.ask();
  collect.mockRejectedValueOnce(new Refused(410));
  await vi.advanceTimersByTimeAsync(1500);
  expect(await late).toBe(false);
  expect(store.asking).toBeNull();
  const stopped = store.ask();
  await vi.advanceTimersByTimeAsync(0);
  store.stopAsking();
  await vi.advanceTimersByTimeAsync(1500);
  expect(await stopped).toBe(false);
  expect(stopAsking).toHaveBeenCalledWith('secret');
  expect(collect).toHaveBeenCalledTimes(1);
});
