import { expect, test, type Page } from '@playwright/test';
import { bypassCoach } from './coachBypass';

/**
 * The first bowl a new player cooks. Real clicks, keys and touches; the debug bridge is
 * only read, apart from choosing the seeded kitchen in the URL.
 */
interface Kitchen {
  stage(): string;
  broth(): { samples: number; inBand: number; heat: number };
  noodleSweep(): number;
  qualities(): (number | null)[];
  required(): string[];
  tickets(): { doneness: 'soft' | 'firm' | 'default' }[];
  ticketScreen(i: number): { x: number; y: number };
  stageArt(): { stage: { text: string }; hint: { text: string } };
}
type W = {
  __nyan?: { registry: { get(k: string): unknown } };
  __nyanService?: Kitchen;
  __nyanTouch?: { screen(name: string): { x: number; y: number } };
};

async function openKitchen(page: Page): Promise<void> {
  await bypassCoach(page);
  await page.goto('/?scene=service&seed=2026');
  await page.waitForFunction(
    () => (window as unknown as W).__nyan?.registry.get('serviceReady') === true,
  );
}
const stage = (page: Page) => page.evaluate(() => (window as unknown as W).__nyanService!.stage());
const broth = (page: Page) => page.evaluate(() => (window as unknown as W).__nyanService!.broth());
const words = (page: Page) =>
  page.evaluate(() => {
    const art = (window as unknown as W).__nyanService!.stageArt();
    return `${art.stage.text}\n${art.hint.text}`;
  });
const ticket = (page: Page, i: number) =>
  page.evaluate((n) => (window as unknown as W).__nyanService!.ticketScreen(n), i);

test('the broth waits while a new player reads the instructions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openKitchen(page);
  const spot = await ticket(page, 0);
  await page.mouse.click(spot.x, spot.y);
  await page.waitForTimeout(2500);
  expect(await stage(page)).toBe('broth');
  expect((await broth(page)).samples).toBe(0);
  await page.screenshot({ path: 'test-results/cooking-after-reading.png' });

  // The first press of the heat starts the hold, and it still ends by itself.
  await page.keyboard.down('Space');
  await expect.poll(async () => (await broth(page)).samples).toBeGreaterThan(0);
  await page.keyboard.up('Space');
  await expect.poll(() => stage(page)).toBe('noodles');
});

test('tapping the heat in pulses cannot stop the noodles while they are raw', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openKitchen(page);
  const spot = await ticket(page, 0);
  await page.mouse.click(spot.x, spot.y);
  // Pulse SPACE from inside the page, one press every 6 frames, so the rhythm carries over
  // the broth -> noodles change exactly as a player's thumb does on any machine.
  const after = await page.evaluate(
    () =>
      new Promise<{ stage: string; sweep: number }>((resolve) => {
        const kitchen = (window as unknown as W).__nyanService!;
        const send = (type: string) => {
          const event = new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true });
          Object.defineProperty(event, 'keyCode', { value: 32 });
          window.dispatchEvent(event);
        };
        let frame = 0;
        let extra = 0;
        const tick = () => {
          frame += 1;
          if (frame % 6 === 0) send('keydown');
          if (frame % 6 === 3) send('keyup');
          if (kitchen.stage() !== 'broth') extra += 1;
          // Two more presses after the broth finished, then look at what they did.
          if (extra >= 12 || frame > 900) {
            send('keyup');
            resolve({ stage: kitchen.stage(), sweep: kitchen.noodleSweep() });
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  expect(after).toMatchObject({ stage: 'noodles' });

  // A real, aimed press still stops them.
  const doneness = await page.evaluate(
    () => (window as unknown as W).__nyanService!.tickets()[0]!.doneness,
  );
  const target = { soft: 0.55, firm: 0.7, default: 0.62 }[doneness];
  await page.waitForFunction(
    (t) => Math.abs((window as unknown as W).__nyanService!.noodleSweep() - t) < 0.05,
    target,
    { polling: 'raf' },
  );
  await page.keyboard.press('Space', { delay: 60 });
  await expect.poll(() => stage(page)).toBe('toppings');
});

test.describe('phones', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const size of [
    { width: 390, height: 664 },
    { width: 750, height: 342 },
  ]) {
    test(`a whole bowl by touch, told only about touch buttons (${size.width}x${size.height})`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openKitchen(page);
      const cdp = await page.context().newCDPSession(page);
      const button = (name: string) =>
        page.evaluate((n) => (window as unknown as W).__nyanTouch!.screen(n), name);
      const hold = async (on: boolean) => {
        const at = await button('action');
        await cdp.send('Input.dispatchTouchEvent', {
          type: on ? 'touchStart' : 'touchEnd',
          touchPoints: on ? [at] : [],
        });
      };
      const noKeys = async (where: string) =>
        expect(await words(page), where).not.toMatch(/SPACE|press|W heat/i);

      const spot = await ticket(page, 0);
      await page.touchscreen.tap(spot.x, spot.y);
      await noKeys('broth');
      expect(await words(page)).toContain('HOLD');
      await page.screenshot({ path: `test-results/cooking-touch-${size.width}.png` });

      await hold(true);
      await page.waitForTimeout(150);
      await hold(false);
      await expect.poll(() => stage(page)).toBe('noodles');
      await noKeys('noodles');
      expect(await words(page)).toContain('STOP');
      await page.waitForFunction(
        () => (window as unknown as W).__nyanService!.noodleSweep() > 0.5,
        undefined,
        { polling: 'raf' },
      );
      await hold(true);
      await hold(false);
      await expect.poll(() => stage(page)).toBe('toppings');
      await noKeys('toppings');
      const n = await page.evaluate(
        () => (window as unknown as W).__nyanService!.required().length,
      );
      for (let i = 0; i < n; i++) {
        const pad = await button(`top${i}`);
        await page.touchscreen.tap(pad.x, pad.y);
      }
      await expect.poll(() => stage(page)).toBe('serve');
      await noKeys('serve');
      await page.waitForTimeout(60);
      const serve = await button('action');
      await page.touchscreen.tap(serve.x, serve.y);
      await expect
        .poll(() => page.evaluate(() => (window as unknown as W).__nyanService!.qualities()[0]))
        .toBeGreaterThan(0);
    });
  }
});
