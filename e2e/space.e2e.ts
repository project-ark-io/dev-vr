import { spawn, type ChildProcess } from 'node:child_process';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import type { XRDevice } from 'iwer';

declare global {
  interface Window {
    emulatedHeadset: XRDevice;
  }
}

const address = 'http://localhost:5191/';
let server: ChildProcess;
let browser: Browser;
let page: Page;
let errors: string[];

/** Waits for an announcement. When it doesn't come, the error shows what was said instead. */
async function said(text: string | RegExp): Promise<void> {
  const live = page.locator('#live');
  const found = live.filter({ hasText: text }).waitFor({ state: 'attached', timeout: 5000 });
  await found.catch(async () => expect(await live.textContent()).toMatch(text));
}

beforeAll(async () => {
  server = spawn('node', ['src/server/main.ts', '--dev', '--port', '5191']);
  await new Promise<void>((ready, reject) => {
    server.stdout?.once('data', () => ready());
    server.once('exit', () => reject(new Error('The server did not start')));
  });
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
}, 30_000);
afterAll(async () => {
  await browser?.close();
  server?.kill();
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
  await said('orders. Server. Healthy');
  await press('Enter');
  await said(/^Opened orders\. Server\. Healthy.*Used by web\. Uses order-total, /);
  await page.reload();
  await said(/^Loaded /);
  expect(page.url()).toBe(`${address}#/system/orders/service/a%2Forders`);
  await press('Escape');
  await said('Inside Orders');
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

interface Aim {
  /** Degrees from straight ahead. */
  right: number;
  up: number;
}

/** Points the right hand from the viewer's eyes, pinches, moves to the last aim and lets go. */
async function pinch(...aims: [Aim, ...Aim[]]): Promise<void> {
  await page.evaluate(async (steps) => {
    const { emulatedHeadset: headset } = window;
    const hand = headset.hands.right;
    if (!hand) throw new Error('No emulated hand');
    const frames = async () => {
      for (let frame = 0; frame < 4; frame++) {
        await new Promise((next) => headset.activeSession?.requestAnimationFrame(next));
      }
    };
    const point = async ({ right, up }: { right: number; up: number }) => {
      const yaw = (-right * Math.PI) / 360;
      const pitch = (up * Math.PI) / 360;
      const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
      hand.position.set(headset.position.x, headset.position.y, headset.position.z);
      hand.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
      await frames();
    };
    const [first, ...rest] = steps;
    if (first) await point(first);
    hand.updatePinchValue(1);
    await frames();
    for (const step of rest) await point(step);
    hand.updatePinchValue(0);
    await frames();
  }, aims);
}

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
  await pinch({ right: 23.2, up: 17.5 });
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
