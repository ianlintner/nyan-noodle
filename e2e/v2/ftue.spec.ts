/**
 * G3.5 FTUE proof: the ghost paw follows real gesture events through five
 * one-way latches, the first reward lands inside 35 s, and a finished guide
 * never returns on reload.
 */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE = process.env.E2E_BASE_PATH ?? '/';
type Rect = { x: number; y: number; w: number; h: number };
type Snapshot = {
  targets: Array<{ id: string; cssRect: Rect; visible?: boolean }>;
  texts: Array<{ id: string; text: string }>;
  copy: Array<{ id: string; words: number }>;
};
type BridgeState = {
  phase: string;
  tick: number;
  served: number;
  waitingCats: number;
  ftueDone: boolean;
  firstRewardAtMs: number | null;
};
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => BridgeState;
    bridgeAdvance?: (ms: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
};

const ref = REFERENCE_VIEWPORTS[0]!; // 390x844@3

async function open(
  browser: Browser,
  info: TestInfo,
): Promise<{ page: Page; context: BrowserContext; cdp: CDPSession }> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}?v2=1&seed=42&pace=1.5x`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  const cdp = await context.newCDPSession(page);
  return { page, context, cdp };
}

const state = (page: Page): Promise<BridgeState> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());

const rectOf = (page: Page, id: string): Promise<Rect | null> =>
  page.evaluate((targetId) => {
    const t = (window as unknown as Hooks)
      .__nyanUi!.snapshot()
      .targets.find((x) => x.id === targetId);
    return t ? t.cssRect : null;
  }, id);

const prompt = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      (window as unknown as Hooks).__nyanUi!.snapshot().texts.find((t) => t.id === 'ftue.prompt')
        ?.text ?? null,
  );

async function touch(page: Page, cdp: CDPSession, id: string, holdMs = 0): Promise<boolean> {
  const r = await rectOf(page, id);
  if (!r) return false;
  const x = Math.round(r.x + r.w / 2);
  const y = Math.round(r.y + r.h / 2);
  const point = [{ x, y, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
}

async function flush(page: Page, ticks = 8): Promise<void> {
  await page.evaluate((n) => {
    for (let i = 0; i < n; i++) (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100);
  }, ticks);
}

async function enterService(page: Page, cdp: CDPSession): Promise<void> {
  await touch(page, cdp, 'title.play');
  await page.waitForFunction(
    () =>
      ['morning', 'service'].includes((window as unknown as Hooks).__nyanV2!.bridgeState!().phase),
    undefined,
    { timeout: 20_000 },
  );
  await touch(page, cdp, 'morning.card.0');
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'service',
    undefined,
    { timeout: 20_000 },
  );
}

test.describe('v2 first-time ghost paw', () => {
  test.setTimeout(90_000);

  test('five gestures complete the FTUE and never repeat after reload', async ({
    browser,
  }, info) => {
    const { page, context, cdp } = await open(browser, info);
    try {
      expect((await state(page)).ftueDone).toBe(false);
      await enterService(page, cdp);
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
        undefined,
        { timeout: 30_000 },
      );
      await expect.poll(() => prompt(page)).toBe('Hold the pot for broth');

      await touch(page, cdp, 'counter.pot', 580);
      await expect.poll(() => prompt(page)).toBe('Tap the basket to stop');
      await touch(page, cdp, 'counter.basket');
      await expect.poll(() => prompt(page)).toBe('Add the shown topping');

      const tops = await page.evaluate(() =>
        (window as unknown as Hooks)
          .__nyanUi!.snapshot()
          .targets.filter((t) => t.id.startsWith('counter.top.') && t.visible !== false)
          .map((t) => t.id),
      );
      expect(tops.length).toBeGreaterThan(0);
      for (const id of tops) await touch(page, cdp, id);
      await flush(page);
      await expect.poll(() => prompt(page)).toBe('Tap the tip to collect');
      const first = (await state(page)).firstRewardAtMs;
      expect(first).not.toBeNull();
      expect(first!).toBeLessThanOrEqual(35_000);

      // Sweeping time alone (and any reward/heart events it produces) must
      // never complete the pet stage: only an accepted user pet does.
      await flush(page, 120);
      expect((await state(page)).ftueDone).toBe(false);
      await expect.poll(() => prompt(page)).toBe('Pet the waiting cat');

      // A cat tap collects a pending tip, focuses an unfocused cat, then pets.
      // Repeat across seats until an accepted user pet persists ftueDone.
      for (let attempt = 0; attempt < 24 && !(await state(page)).ftueDone; attempt++) {
        const seats = await page.evaluate(() =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.filter((t) => t.id.startsWith('world.cat.') && t.visible !== false)
            .map((t) => t.id),
        );
        for (const id of seats) if (!(await state(page)).ftueDone) await touch(page, cdp, id);
        await flush(page, 3);
      }
      expect((await state(page)).ftueDone).toBe(true);
      await expect.poll(() => prompt(page)).toBeNull();
      const copy = await page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .copy.find((c) => c.id === 'ftue.copy') ?? null,
      );
      expect(copy?.words ?? 0).toBeLessThanOrEqual(12);

      // The settings notice is synchronous; let the IndexedDB write land.
      await page.waitForTimeout(400);
      await page.reload();
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      expect((await state(page)).ftueDone).toBe(true);
      expect(await prompt(page)).toBeNull();
    } finally {
      await context.close();
    }
  });
});
