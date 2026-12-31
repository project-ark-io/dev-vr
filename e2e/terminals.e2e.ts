import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { KeyFile } from '../src/server/terminals/key-file.ts';
import * as space from './support/space.ts';

const address = 'http://localhost:5191/';
const folder = process.env['DEV_VR_KEYS'] ?? '';
const file = new KeyFile(folder);
let browser: Browser;
let context: BrowserContext;
let page: Page;
let phone: Page;
const errors: string[] = [];

const said = (text: string | RegExp) => space.said(page, text);
const press = async (...keys: string[]) => {
  for (const key of keys) await page.locator('#space').press(key);
};
/** What the server would show an unlocked page. */
const screen = () =>
  page.evaluate(async () => (await fetch('/api/terminals/agent')).text().catch(() => ''));

beforeAll(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
  context = await browser.newContext();
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await addPasskeyDevice(page);
}, 60_000);

/** Chrome's own pretend passkey device, which always recognizes its owner. */
async function addPasskeyDevice(owner: Page): Promise<void> {
  const devtools = await owner.context().newCDPSession(owner);
  await devtools.send('WebAuthn.enable');
  await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
}
afterAll(async () => {
  await browser?.close();
  expect(errors).toEqual([]);
});

it('adds a passkey with a code from this computer, then shows the terminals', async () => {
  await page.goto(`${address}#/terminals`);
  await page.locator('#code').fill('WRONG-CODES');
  await page.locator('#setup button').click();
  await said(/^Couldn't add a passkey/);
  expect(await screen()).toContain('Terminals are locked');
  await page.locator('#code').fill(file.newCode());
  await page.locator('#setup button').click();
  await said('Terminals are unlocked');
  await press('ArrowRight');
  await said('agent. Terminal. Running agent. storefront · show-order-totals');
});

it('locks even while typing live, and unlocks again with the passkey', async () => {
  await press('Enter');
  await page.locator('#keys').click();
  await said(/^Live: every key goes to agent/);
  await page.locator('#lock').click();
  await said('Terminals are locked');
  expect(await screen()).toContain('Terminals are locked');
  expect(await page.locator('#keys').isVisible()).toBe(false);
  await page.keyboard.type('zzz');
  await page.goto(`${address}#/terminals/agent`);
  await expect.poll(() => page.url()).toBe(`${address}#/terminals`);
  await page.locator('#lock').click();
  await said('Terminals are unlocked');
  expect(await screen()).not.toContain('zzz');
});

it('is unlocked by a phone without leaving VR', async () => {
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 } });
  phone = await phones.newPage();
  phone.on('pageerror', (error) => errors.push(error.message));
  await addPasskeyDevice(phone);
  // Only the phone's passkey is left, as on a headset that never had one.
  for (const { id } of file.passkeys) file.remove(id);
  await phone.goto(`${address}approve`);
  await phone.locator('#code').fill(file.newCode());
  await phone.locator('#setup button').click();
  await phone.getByText('This phone is added.').waitFor();

  await page.goto(`${address}?controls=off&phone#/terminals`);
  await page.locator('#ask').waitFor();
  await page.locator('#enter').click();
  await page.waitForFunction(() => window.emulatedHeadset?.activeSession);
  await page.evaluate(() => (window.emulatedHeadset.primaryInputMode = 'hand'));
  await space.pinch(page, { right: 0, up: -2 });
  await said(/^On your phone, open localhost:5191\/approve and enter \d{4}$/);
  const number = /\d{4}$/.exec((await page.locator('#live').textContent()) ?? '')?.[0] ?? '';
  await phone.locator('#number').fill(number === '1000' ? '1001' : '1000');
  await phone.locator('#approve button').click();
  await phone.getByText(/^No headset is showing that number/).waitFor();
  expect(await screen()).toContain('Terminals are locked');
  await phone.locator('#number').fill(number);
  await phone.locator('#approve button').click();
  await phone.getByText(/^Done/).waitFor();
  await said('Terminals are unlocked');
  expect(await screen()).toContain('stamp');
  await phones.close();
  await page.goto(`${address}#/terminals`);
  await expect.poll(() => page.locator('#lock').textContent()).toBe('Lock terminals');
});

it('types a line from the keyboard', async () => {
  await press('ArrowRight', 'Enter');
  await said('Opened agent');
  await press('Enter');
  await page.keyboard.type('run the tests');
  await said('Ready to send: run the tests');
  expect(await screen()).not.toContain('run the tests');
  await page.keyboard.press('Enter');
  await expect.poll(screen).toContain('You sent: run the tests');
  await press('Escape');
  await said(/^Terminals\. 2 open/);
});

it('sends every key as it is pressed while live typing is on', async () => {
  await page.goto(`${address}#/terminals/shell`);
  const keys = page.locator('#keys');
  await keys.click();
  await said(/^Live: every key goes to shell/);
  const shell = () => page.evaluate(async () => (await fetch('/api/terminals/shell')).text());
  await page.keyboard.type('npm tesst');
  for (const key of ['Backspace', 'Backspace', 't']) await page.keyboard.press(key);
  await expect.poll(shell).toContain('"npm test"');
  // Keys that mean something to the page belong to the terminal now.
  for (const key of ['Escape', 'Tab', 'ArrowLeft', '+']) await page.keyboard.press(key);
  await page.keyboard.press('Control+c');
  await expect.poll(shell).toContain('npm test+^C');
  expect(page.url()).toBe(`${address}#/terminals/shell`);
  await page.keyboard.press('Control+Shift+Enter');
  await said('Live typing stopped');
  const before = await shell();
  await press('-');
  await said(/^Text size/);
  expect(await shell()).toBe(before);
});

it('types live in VR only after it is chosen, and a pinch can only stop it', async () => {
  await page.goto(`${address}?controls=off&live#/terminals/shell`);
  await expect.poll(() => page.locator('#keys').isVisible()).toBe(true);
  await page.locator('#enter').click();
  await page.waitForFunction(() => window.emulatedHeadset?.activeSession);
  await page.evaluate(() => (window.emulatedHeadset.primaryInputMode = 'hand'));
  const shell = () => page.evaluate(async () => (await fetch('/api/terminals/shell')).text());
  const button = { right: 26, up: -15.5 };
  await space.pinch(page, button);
  await said(/^Live: every key goes to shell/);
  await page.keyboard.type('from vr');
  await expect.poll(shell).toContain('from vr');
  await space.pinch(page, button);
  await said('Live typing stopped');
  await page.keyboard.type('zzz');
  expect(await shell()).not.toContain('zzz');
});

it('never answers an agent with one pinch', async () => {
  await page.goto(`${address}?controls=off#/terminals/agent`);
  await expect.poll(() => page.locator('#typing').isVisible()).toBe(true);
  await page.locator('#enter').click();
  await page.waitForFunction(() => window.emulatedHeadset?.activeSession);
  await page.evaluate(() => (window.emulatedHeadset.primaryInputMode = 'hand'));
  const before = await screen();
  const interrupt = { right: 29, up: -19.1 };
  const send = { right: 9.9, up: -17.6 };
  await space.pinch(page, interrupt);
  await said('Ready to send: Ctrl+C');
  await space.pinch(page, interrupt);
  expect(await screen()).toBe(before);
  await space.pinch(page, send);
  await said('Sent');
  await expect.poll(screen).toContain('^C');
  const log = readFileSync(join(folder, 'activity.log'), 'utf8');
  expect(log).toContain('sent interrupt to "agent"');
});
