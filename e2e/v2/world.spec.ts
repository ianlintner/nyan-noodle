/** G3.2 live world proof: service boot, cat actors, bubbles and tap commands. */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE = process.env.E2E_BASE_PATH ?? '/';
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; zone: string; cssRect: Rect; visible?: boolean };
type Snapshot = {
  cssW: number;
  cssH: number;
  targets: Target[];
  texts: Array<{ id: string; text: string; cssRect: Rect }>;
};
type BridgeState = { phase: string; tick: number; served: number; waitingCats: number };
type Stamped = { tick: number; cmd: { t: string; cat?: number } };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => BridgeState;
    bridgeCommands?: () => Stamped[];
    bridgeAdvance?: (deltaMs: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
};

async function open(
  browser: Browser,
  testInfo: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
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
  return { page, context };
}

const phase = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase);

async function tap(page: Page, id: string): Promise<boolean> {
  const rect = await page.evaluate((targetId) => {
    const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
    const target = snap.targets.find((t) => t.id === targetId);
    return target ? target.cssRect : null;
  }, id);
  if (!rect) return false;
  await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
  return true;
}

/** Runs unchanged across G3.2..G3.6: counter.primary/title.play, then morning.card.0. */
async function enterService(page: Page): Promise<void> {
  for (const id of ['counter.primary', 'title.play']) if (await tap(page, id)) break;
  await page.waitForFunction(
    () =>
      ['morning', 'service'].includes((window as unknown as Hooks).__nyanV2!.bridgeState!().phase),
    undefined,
    { timeout: 15_000 },
  );
  if ((await phase(page)) === 'morning') {
    await tap(page, 'morning.card.0');
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'service',
      undefined,
      { timeout: 15_000 },
    );
  }
  expect(await phase(page)).toBe('service');
}

test.describe('v2 live cat world', () => {
  test.setTimeout(90_000);
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} cats arrive, seat, show bubbles and accept taps`, async ({
      browser,
    }, info) => {
      const { page, context } = await open(browser, info, ref);
      try {
        await enterService(page);
        // Live sim advances: the first cat arrives at tick 5 and seats shortly after.
        await page.waitForFunction(
          () => (window as unknown as Hooks).__nyanV2!.bridgeState!().tick >= 12,
          undefined,
          { timeout: 30_000 },
        );
        const state = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeState!(),
        );
        expect(state.phase).toBe('service');
        expect(state.tick).toBeGreaterThanOrEqual(12);

        // A live cat occupies a seat; the corresponding UI target is visible.
        await page.waitForFunction(
          () => {
            const h = window as unknown as Hooks;
            const snap = h.__nyanUi!.snapshot();
            return snap.targets.some((t) => t.id.startsWith('world.cat.'));
          },
          undefined,
          { timeout: 30_000 },
        );
        const ui = await page.evaluate(() => {
          const h = window as unknown as Hooks;
          const snap = h.__nyanUi!.snapshot();
          return {
            cats: snap.targets.filter((t) => t.id.startsWith('world.cat.')),
            bubbles: snap.texts.filter((t) => t.id.startsWith('order.bubble.')),
            cssW: snap.cssW,
            cssH: snap.cssH,
          };
        });
        expect(ui.cats.length).toBeGreaterThan(0);
        for (const target of ui.cats) {
          expect(target.zone).toBe('world');
          expect(target.cssRect.w).toBeGreaterThanOrEqual(45);
          expect(target.cssRect.h).toBeGreaterThanOrEqual(45);
          expect(target.cssRect.x).toBeGreaterThanOrEqual(0);
          expect(target.cssRect.y).toBeGreaterThanOrEqual(0);
          expect(target.cssRect.x + target.cssRect.w).toBeLessThanOrEqual(ui.cssW + 0.01);
          expect(target.cssRect.y + target.cssRect.h).toBeLessThanOrEqual(ui.cssH + 0.01);
        }
        for (let i = 0; i < ui.cats.length; i++) {
          for (let j = i + 1; j < ui.cats.length; j++) {
            const a = ui.cats[i]!;
            const b = ui.cats[j]!;
            const gapX = Math.max(
              b.cssRect.x - (a.cssRect.x + a.cssRect.w),
              a.cssRect.x - (b.cssRect.x + b.cssRect.w),
            );
            const gapY = Math.max(
              b.cssRect.y - (a.cssRect.y + a.cssRect.h),
              a.cssRect.y - (b.cssRect.y + b.cssRect.h),
            );
            expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(8);
          }
        }
        expect(ui.bubbles.length).toBeGreaterThan(0);
        for (const bubble of ui.bubbles) expect(bubble.text).toMatch(/^(SHO|MIS|TON|\.\.\.)$/);

        // Tap a cat: a focus/pet/collect command reaches the bridge command log.
        const before = await page.evaluate(
          () => (window as unknown as Hooks).__nyanV2!.bridgeCommands!().length,
        );
        await tap(page, ui.cats[0]!.id);
        await page.waitForFunction(
          (n) => (window as unknown as Hooks).__nyanV2!.bridgeCommands!().length > n,
          before,
          { timeout: 10_000 },
        );
        const log = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeCommands!(),
        );
        expect(log.some((s) => ['focus', 'pet', 'collect'].includes(s.cmd.t))).toBe(true);
      } finally {
        await context.close();
      }
    });
  }

  test('closing day returns to morning via counter.primary', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, info, ref);
    try {
      await enterService(page);
      await page.evaluate(() => {
        const h = window as unknown as Hooks;
        // 1250 ticks at 5 per clamped advance; the sim closes on its own.
        for (let i = 0; i < 400 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
          h.__nyanV2!.bridgeAdvance!(500);
      });
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'closing',
        undefined,
        { timeout: 10_000 },
      );
      expect(await tap(page, 'counter.primary')).toBe(true);
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'morning',
        undefined,
        { timeout: 10_000 },
      );
    } finally {
      await context.close();
    }
  });
});
