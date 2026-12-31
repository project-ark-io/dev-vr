import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { KeyFile } from '../src/server/terminals/key-file.ts';
import { askMs } from '../src/server/terminals/asks.ts';
import { idleMs, Lock, longestMs, type Visitor } from '../src/server/terminals/lock.ts';
import { Authenticator } from './support/authenticator.ts';

const host = 'vr.lab.example.com';
const origin = `https://${host}`;
const owner: Visitor = { user: 'owner@example.com', host, origin };
const minute = 60_000;

let folder: string;
let file: KeyFile;
let now: number;
let lock: Lock;
let device: Authenticator;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dev-vr-keys-'));
  file = new KeyFile(folder);
  now = Date.now();
  lock = new Lock(file, () => now);
  device = new Authenticator();
});

async function setUp(visitor = owner): Promise<string | null> {
  const code = file.newCode(now);
  const options = await lock.startSetup(visitor, code);
  if (!options) return null;
  const { challenge } = options;
  return lock.finishSetup(visitor, code, device.register({ ...visitor, challenge }));
}

const start = async (visitor = owner) => (await lock.startUnlock(visitor)).challenge;
const refused = (attempt: Promise<string | null>) => attempt.catch(() => null);

describe('adding a passkey', () => {
  it('needs a code made on this computer, once', async () => {
    expect(await lock.startSetup(owner, 'AAAAA-AAAAA')).toBeNull();
    const code = file.newCode(now);
    const first = await lock.startSetup(owner, code.toLowerCase());
    const second = await lock.startSetup(owner, code);
    const answer = (challenge = '') => device.register({ ...owner, challenge });
    expect(await lock.finishSetup(owner, code, answer(first?.challenge))).toBeTruthy();
    expect(await lock.finishSetup(owner, code, answer(second?.challenge))).toBeNull();
    expect(file.passkeys).toHaveLength(1);
  });

  it('drops a code after ten minutes or five wrong tries', async () => {
    const old = file.newCode(now);
    now += 11 * minute;
    expect(await lock.startSetup(owner, old)).toBeNull();
    const guessed = file.newCode(now);
    for (let tries = 0; tries < 5; tries++) await lock.startSetup(owner, 'WRONG');
    expect(await lock.startSetup(owner, guessed)).toBeNull();
  });

  it('keeps no code, and lets nobody else read the files', async () => {
    const code = file.newCode(now);
    await lock.startSetup(owner, 'WRONG');
    const saved = readFileSync(join(folder, 'passkeys.json'), 'utf8');
    expect(saved).not.toContain(code.replace('-', ''));
    for (const name of ['passkeys.json', 'activity.log']) {
      expect(statSync(join(folder, name)).mode & 0o077, name).toBe(0);
    }
  });

  it('refuses a device that did not check the person', async () => {
    const code = file.newCode(now);
    const { challenge = '' } = (await lock.startSetup(owner, code)) ?? {};
    const answer = device.register({ ...owner, challenge, verified: false });
    expect(await refused(lock.finishSetup(owner, code, answer))).toBeNull();
    expect(file.passkeys).toEqual([]);
  });
});

describe('unlocking', () => {
  beforeEach(async () => void (await setUp()));

  it('opens for the right passkey', async () => {
    const token = await lock.finishUnlock(
      owner,
      device.answer({ ...owner, challenge: await start() }),
    );
    expect(lock.isOpen(owner, token)).toBe(true);
    expect(lock.isOpen(owner, `${token}x`)).toBe(false);
    expect(lock.isOpen(owner, null)).toBe(false);
  });

  it('refuses an answer used twice, made up, or too late', async () => {
    const answer = device.answer({ ...owner, challenge: await start() });
    expect(await lock.finishUnlock(owner, answer)).toBeTruthy();
    expect(await refused(lock.finishUnlock(owner, answer))).toBeNull();
    const invented = device.answer({ ...owner, challenge: 'aW52ZW50ZWQ' });
    expect(await refused(lock.finishUnlock(owner, invented))).toBeNull();
    const late = device.answer({ ...owner, challenge: await start() });
    now += 3 * minute;
    expect(await refused(lock.finishUnlock(owner, late))).toBeNull();
  });

  it('refuses another site, another device, and a device that did not check the person', async () => {
    const signings = [
      { ...owner, origin: 'https://evil.example' },
      { ...owner, host: 'evil.example' },
      { ...owner, verified: false },
    ];
    for (const signing of signings) {
      const answer = device.answer({ ...signing, challenge: await start() });
      expect(await refused(lock.finishUnlock(owner, answer))).toBeNull();
    }
    const stranger = new Authenticator().answer({ ...owner, challenge: await start() });
    expect(await refused(lock.finishUnlock(owner, stranger))).toBeNull();
    const forged = { ...stranger, id: device.id.toString('base64url') };
    expect(await refused(lock.finishUnlock(owner, forged))).toBeNull();
  });

  it('gives nothing to someone else who is signed in', async () => {
    const other = { ...owner, user: 'other@example.com' };
    expect(lock.isReady(other)).toBe(false);
    const answer = device.answer({ ...other, challenge: await start(other) });
    expect(await refused(lock.finishUnlock(other, answer))).toBeNull();
    const token = await lock.finishUnlock(
      owner,
      device.answer({ ...owner, challenge: await start() }),
    );
    expect(lock.isOpen(other, token)).toBe(false);
    expect(lock.isOpen(owner, token)).toBe(true);
  });
});

describe('unlocking another device with a phone', () => {
  beforeEach(async () => void (await setUp()));

  const ask = (visitor = owner) => {
    const asked = lock.ask(visitor);
    if (!asked) throw new Error('Not allowed to ask');
    return asked;
  };
  const sign = async (number: string, phone = device) => {
    const options = await lock.startApproval(owner, number);
    return phone.answer({ ...owner, challenge: options?.challenge ?? '' });
  };
  const approve = async (number: string) =>
    lock.finishApproval(owner, number, await sign(number)).catch(() => false);
  const tokenOf = (answer: ReturnType<Lock['collect']>) =>
    answer && answer !== 'waiting' ? answer.token : null;

  it('opens the device that asked, once', async () => {
    const { number, secret } = ask();
    expect(lock.collect(owner, secret)).toBe('waiting');
    expect(await approve(number)).toBe(true);
    const token = tokenOf(lock.collect(owner, secret));
    expect(lock.isOpen(owner, token)).toBe(true);
    expect(lock.collect(owner, secret)).toBeNull();
    file.remove(device.id.toString('base64url'));
    expect(lock.isOpen(owner, token)).toBe(false);
  });

  it('opens only the device whose number was entered', async () => {
    const thief = ask();
    const headset = ask();
    expect(thief.number).not.toBe(headset.number);
    expect(await approve(headset.number)).toBe(true);
    expect(lock.collect(owner, thief.secret)).toBe('waiting');
    expect(lock.collect(owner, headset.number)).toBeNull();
    expect(tokenOf(lock.collect(owner, headset.secret))).toBeTruthy();
  });

  it('refuses an answer meant for another device or another purpose', async () => {
    const thief = ask();
    const headset = ask();
    const swapped = await sign(headset.number);
    expect(await lock.finishApproval(owner, thief.number, swapped).catch(() => false)).toBe(false);
    const unlocking = device.answer({ ...owner, challenge: await start() });
    expect(await lock.finishApproval(owner, thief.number, unlocking).catch(() => false)).toBe(
      false,
    );
    expect(await refused(lock.finishUnlock(owner, await sign(headset.number)))).toBeNull();
    expect(lock.collect(owner, thief.secret)).toBe('waiting');
  });

  it('refuses a passkey it does not know, and one that did not check the person', async () => {
    const { number, secret } = ask();
    const stranger = await sign(number, new Authenticator());
    expect(await lock.finishApproval(owner, number, stranger)).toBe(false);
    const { challenge = '' } = (await lock.startApproval(owner, number)) ?? {};
    const unchecked = device.answer({ ...owner, challenge, verified: false });
    expect(await lock.finishApproval(owner, number, unchecked).catch(() => false)).toBe(false);
    expect(lock.collect(owner, secret)).toBe('waiting');
  });

  it('ends when it takes too long, before or after approval, or is stopped', async () => {
    const late = ask();
    const signed = await sign(late.number);
    now += askMs + 1;
    expect(await lock.finishApproval(owner, late.number, signed)).toBe(false);
    expect(lock.collect(owner, late.secret)).toBeNull();
    const forgotten = ask();
    expect(await approve(forgotten.number)).toBe(true);
    now += askMs + 1;
    expect(lock.collect(owner, forgotten.secret)).toBeNull();
    const stopped = ask();
    lock.stopAsking(stopped.secret);
    expect(await lock.startApproval(owner, stopped.number)).toBeNull();
  });

  it('keeps people and addresses apart, and only a few devices waiting', async () => {
    const other = { ...owner, user: 'other@example.com' };
    const elsewhere = { ...owner, host: 'other.lab.example.com' };
    expect(lock.ask(other)).toBeNull();
    const first = ask();
    for (const visitor of [other, elsewhere]) {
      expect(await lock.startApproval(visitor, first.number)).toBeNull();
      expect(lock.collect(visitor, first.secret)).toBeNull();
    }
    for (let extra = 0; extra < 3; extra++) ask();
    expect(lock.collect(owner, first.secret)).toBeNull();
  });
});

describe('locking again', () => {
  it('happens when idle, and after a working day even when busy', async () => {
    const idle = await setUp();
    now += idleMs + 1;
    expect(lock.isOpen(owner, idle)).toBe(false);
    const busy = await lock.finishUnlock(
      owner,
      device.answer({ ...owner, challenge: await start() }),
    );
    for (let spent = 0; spent < longestMs; spent += idleMs) {
      expect(lock.isOpen(owner, busy)).toBe(true);
      now += idleMs;
    }
    now += 1;
    expect(lock.isOpen(owner, busy)).toBe(false);
  });

  it('happens at once when asked, or when the passkey is removed', async () => {
    const token = await setUp();
    lock.close(token);
    expect(lock.isOpen(owner, token)).toBe(false);
    const again = await lock.finishUnlock(
      owner,
      device.answer({ ...owner, challenge: await start() }),
    );
    expect(lock.isOpen(owner, again)).toBe(true);
    file.remove(device.id.toString('base64url'));
    expect(lock.isOpen(owner, again)).toBe(false);
  });

  it('stays locked when the passkey file is damaged', async () => {
    const token = await setUp();
    writeFileSync(join(folder, 'passkeys.json'), '{"passkeys":');
    expect(() => lock.isOpen(owner, token)).toThrow();
  });
});
