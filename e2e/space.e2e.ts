import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import * as space from './support/space.ts';

const address = 'http://localhost:5191/';
let browser: Browser;
let page: Page;
let errors: string[];

beforeAll(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
}, 30_000);
afterAll(async () => {
  await browser?.close();
});

beforeEach(async () => {
  page = await browser.newPage();
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(address);
  await said(/^Loaded /);
});
afterEach(async () => {
  await page.close();
  expect(errors).toEqual([]);
});

const said = (text: string | RegExp) => space.said(page, text);
const pinch = (...aims: Parameters<typeof space.pinch>[1][]) => space.pinch(page, ...aims);
const press = async (...keys: string[]) => {
  for (const key of keys) await page.locator('#space').press(key);
};

it('goes from the map into a system, a pull request and back, with the keyboard', async () => {
  await press('ArrowRight');
  await said(/^Storefront\. System\. 3 healthy/);
  await press('Enter');
  await said('Inside Storefront');
  expect(page.url()).toBe(`${address}#/system/storefront`);
  await press('ArrowRight');
  await said('storefront. Repo. 3 commits since shipping. 12 open');
  await press('Enter');
  await said(/^Inside storefront\. web: Version \w{7} · shipped .* · 3 commits since/);
  expect(page.url()).toBe(`${address}#/system/storefront/repo/storefront`);
  await press('ArrowDown');
  await said(/storefront: .* Ready to merge/);
  await press('Enter');
  await said(/^Opened /);
  expect(page.url()).toBe(`${address}#/pr/storefront/100`);
  await press('ArrowRight');
  await said('src/orders/total.ts');
  await press('PageDown');
  await said(/^Rows (?!1–)/);
  await press('Escape');
  expect(page.url()).toBe(`${address}#/system/storefront/repo/storefront`);
  await press('ArrowDown');
  await said(/storefront: .* Ready to merge/);
  await press('Escape');
  expect(page.url()).toBe(`${address}#/system/storefront`);
  await press('Escape');
  expect(page.url()).toBe(`${address}#/`);
});

it('opens a service and says what it talks to', async () => {
  await page.goto(`${address}#/system/orders`);
  await said('Inside Orders');
  await press('ArrowRight', 'ArrowRight');
  await said(/^orders\. Server\. Healthy\. [\d,]+ requests · 2 failed in the last day$/);
  await press('Enter');
  await said(/^Opened orders\. Server\. Healthy.*Used by web\. Uses order-total, /);
  await page.reload();
  await said(/^Loaded /);
  expect(page.url()).toBe(`${address}#/system/orders/service/a%2Forders`);
  await press('Escape');
  await said('Inside Orders');
});

it('lists what needs tending and goes straight to it and back', async () => {
  await press('t');
  await said(/^Needs tending\. \d+ rotting · \d+ wilting/);
  expect(page.url()).toBe(`${address}#/tend`);
  await press('ArrowDown');
  await said(/^\S+\. Untouched for \d+ days: .*\. 1 of \d+$/);
  await press('Enter');
  await said(/^Opened /);
  expect(page.url()).toContain('#/pr/');
  await press('Escape');
  await said(/^Needs tending/);
  await press('Escape');
  await said('Map of systems');
  expect(page.url()).toBe(`${address}#/`);
});

it('keeps the open pull request on refresh, and Back closes it', async () => {
  await page.goto(`${address}#/system/storefront`);
  await said('Inside Storefront');
  await page.goto(`${address}#/pr/storefront/100`);
  await said(/^Opened /);
  await page.reload();
  await said(/^Opened /);
  await page.goBack();
  await said('Inside Storefront');
});

it('reviews a pull request by hand alone in the pretend headset', async () => {
  await page.goto(`${address}?controls=off`);
  await said(/^Loaded /);
  await page.locator('#enter').click();
  await page.waitForFunction(() => window.emulatedHeadset?.activeSession);
  await page.evaluate(() => (window.emulatedHeadset.primaryInputMode = 'hand'));

  await pinch({ right: 5, up: 14 });
  await said('Inside Warehouse');

  await pinch({ right: 5.4, up: 5 });
  await said(/^Opened warehouse\. Server/);
  await pinch({ right: 23.2, up: 19.8 });
  await said('Inside Warehouse');

  await pinch({ right: -20.9, up: -2 });
  await said(/^Inside warehouse\. warehouse: Version not recorded/);
  await pinch({ right: -10.9, up: 14 });
  await said(/^Opened Show order totals/);
  expect(page.url()).toContain('#/pr/warehouse/103');

  const firstFile = { right: -28.5, up: 11.8 };
  await pinch(firstFile);
  await said('src/orders/total.ts');

  await pinch({ right: 10, up: -10 }, { right: 10, up: 0 }, { right: 10, up: 10 });
  await said(/^Rows (?!1–)/);
  expect(page.url()).toContain('#/pr/warehouse/103');

  await pinch({ right: 31.6, up: 17.9 });
  await said(/^Inside warehouse\. /);
  expect(page.url()).toMatch(/#\/system\/warehouse\/repo\/warehouse$/);
});
