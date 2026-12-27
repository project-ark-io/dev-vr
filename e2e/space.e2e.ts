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

const said = (text: string | RegExp) =>
  page.locator('#live', { hasText: text }).waitFor({ state: 'attached' });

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

it('opens a ready pull request, reads its diff and returns, with the keyboard', async () => {
  await press('ArrowRight');
  await said(/storefront: .* Ready to merge/);
  await press('Enter');
  await said(/^Opened /);
  expect(page.url()).toBe(`${address}#/storefront/100`);
  await press('ArrowRight');
  await said('src/orders/total.ts');
  await press('PageDown');
  await said(/^Rows (?!1–)/);
  await press('Escape');
  expect(page.url()).toBe(`${address}#/`);
  await press('ArrowDown');
  await said(/storefront: .* Ready to merge/);
});

it('keeps the open pull request on refresh, and Back closes it', async () => {
  await press('ArrowRight', 'Enter');
  await said(/^Opened /);
  await page.reload();
  await said(/^Opened /);
  await page.goBack();
  expect(page.url()).not.toContain('storefront');
  await press('ArrowRight');
  await said(/storefront: /);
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

  await pinch({ right: 0, up: 14 });
  await said(/^Opened /);
  expect(page.url()).toContain('#/warehouse/103');

  const firstFile = { right: -28.5, up: 11.8 };
  await pinch(firstFile);
  await said('src/orders/total.ts');

  await pinch({ right: 10, up: -10 }, { right: 10, up: 0 }, { right: 10, up: 10 });
  await said(/^Rows (?!1–)/);
  expect(page.url()).toContain('#/warehouse/103');

  await pinch({ right: 31.6, up: 17.9 });
  expect(page.url()).toMatch(/#\/$/);
});
