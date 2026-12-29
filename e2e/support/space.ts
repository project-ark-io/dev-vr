import type { XRDevice } from 'iwer';
import type { Page } from 'playwright-core';
import { expect } from 'vitest';

declare global {
  interface Window {
    emulatedHeadset: XRDevice;
  }
}

/** Waits for an announcement. When it doesn't come, the error shows what was said instead. */
export async function said(page: Page, text: string | RegExp): Promise<void> {
  const live = page.locator('#live');
  const found = live.filter({ hasText: text }).waitFor({ state: 'attached', timeout: 5000 });
  await found.catch(async () => expect(await live.textContent()).toMatch(text));
}

export interface Aim {
  /** Degrees from straight ahead. */
  right: number;
  up: number;
}

/** Points the right hand from the viewer's eyes, pinches, moves to the last aim and lets go. */
export async function pinch(page: Page, ...aims: Aim[]): Promise<void> {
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
