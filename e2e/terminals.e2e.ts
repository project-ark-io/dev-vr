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
  // Chrome's own pretend passkey device, which always recognizes its owner.
  const devtools = await context.newCDPSession(page);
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
}, 60_000);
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

it('locks, and unlocks again with the passkey', async () => {
  await page.locator('#lock').click();
  await said('Terminals are locked');
  expect(await screen()).toContain('Terminals are locked');
  await page.goto(`${address}#/terminals/agent`);
  await expect.poll(() => page.url()).toBe(`${address}#/terminals`);
  await page.locator('#lock').click();
  await said('Terminals are unlocked');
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
