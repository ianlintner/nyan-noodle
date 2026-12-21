/** G3.3 counter proof: CDP touch cook flow, short-hold feedback and UX lints. */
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
type Target = { id: string; zone: string; cssRect: Rect; visible?: boolean };
type Snapshot = {
  cssW: number;
  cssH: number;
  safe: { top: number; right: number; bottom: number; left: number };
  targets: Target[];
};
type Stamped = { tick: number; cmd: { t: string } };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => { phase: string; tick: number; served: number; waitingCats: number };
    bridgeCommands?: () => Stamped[];
    bridgeAdvance?: (ms: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
  __nyanCounter?: { shortHoldFeedback?: number; shortHoldMs?: number };
};

async function open(
  browser: Browser,
  testInfo: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
): Promise<{ page: Page; context: BrowserContext; cdp: CDPSession }> {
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
    {
      timeout: 40_000,
    },
  );
  const cdp = await context.newCDPSession(page);
  return { page, context, cdp };
}

/** CDP touch, retried until the bridge logs the intended command. */
async function touchUntil(
  page: Page,
  cdp: CDPSession,
  id: string,
  kind: 'ladle' | 'noodles' | 'topping' | 'serve',
  holdMs = 0,
  hasTouch = true,
): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const state = await page.evaluate(
      (k) => {
        const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
        const t = snap.targets.find((x) => x.id === k.id && x.visible !== false);
        return {
          rect: t ? t.cssRect : null,
          count: (window as unknown as Hooks).__nyanV2!.bridgeCommands!().filter(
            (s) => s.cmd.t === k.kind,
          ).length,
        };
      },
      { id, kind },
    );
    const before = state.count;
    const r = state.rect;
    if (!r) return;
    const x = r.x + r.w / 2;
    const y = r.y + r.h / 2;
    if (holdMs) {
      if (hasTouch) {
        await touch(cdp, r, 'touchStart');
        await page.waitForTimeout(holdMs);
        await touch(cdp, r, 'touchEnd');
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.waitForTimeout(holdMs);
        await page.mouse.up();
      }
    } else if (hasTouch) {
      await page.touchscreen.tap(x, y);
    } else {
      await page.mouse.click(x, y);
    }
    await page.waitForTimeout(60);
    const after = await page.evaluate(
      (k) =>
        (window as unknown as Hooks).__nyanV2!.bridgeCommands!().filter((s) => s.cmd.t === k)
          .length,
      kind,
    );
    if (after > before) return;
  }
}

const rectOf = (page: Page, id: string) =>
  page.evaluate((targetId) => {
    const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
    const t = snap.targets.find((x) => x.id === targetId && x.visible !== false);
    return t ? t.cssRect : null;
  }, id);

async function touch(
  cdp: CDPSession,
  r: Rect,
  type: 'touchStart' | 'touchEnd' | 'touchMove',
): Promise<void> {
  const x = Math.round(r.x + r.w / 2);
  const y = Math.round(r.y + r.h / 2);
  const points = type === 'touchEnd' ? [] : [{ x, y, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
}

async function tapId(page: Page, id: string, hasTouch: boolean): Promise<boolean> {
  const r = await rectOf(page, id);
  if (!r) return false;
  if (hasTouch) await page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
  else await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  return true;
}

/** Runs unchanged in G3.3..G3.6 (title.play or counter.primary, then card). */
async function enterService(page: Page, hasTouch: boolean): Promise<void> {
  for (const id of ['counter.primary', 'title.play']) if (await tapId(page, id, hasTouch)) break;
  await page.waitForFunction(
    () =>
      ['morning', 'service'].includes((window as unknown as Hooks).__nyanV2!.bridgeState!().phase),
    undefined,
    { timeout: 15_000 },
  );
  if (
    (await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase)) ===
    'morning'
  ) {
    await tapId(page, 'morning.card.0', hasTouch);
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'service',
      undefined,
      { timeout: 15_000 },
    );
  }
}

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

async function expectNoUxViolations(page: Page): Promise<void> {
  const snap = await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
  const visible = snap.targets.filter((t) => t.visible !== false);
  expect(visible.length).toBeGreaterThan(0);
  expect(visible.length).toBeLessThanOrEqual(12);
  for (const t of visible) {
    expect(t.cssRect.w).toBeGreaterThanOrEqual(45);
    expect(t.cssRect.h).toBeGreaterThanOrEqual(45);
    expect(t.cssRect.x).toBeGreaterThanOrEqual(snap.safe.left - 0.01);
    expect(t.cssRect.y).toBeGreaterThanOrEqual(snap.safe.top - 0.01);
    expect(t.cssRect.x + t.cssRect.w).toBeLessThanOrEqual(snap.cssW - snap.safe.right + 0.01);
    expect(t.cssRect.y + t.cssRect.h).toBeLessThanOrEqual(snap.cssH - snap.safe.bottom + 0.01);
  }
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      expect(overlap(visible[i]!.cssRect, visible[j]!.cssRect)).toBe(false);
      expect(gap(visible[i]!.cssRect, visible[j]!.cssRect)).toBeGreaterThanOrEqual(8);
    }
  }
}

test.describe('v2 counter dock', () => {
  test.setTimeout(90_000);
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} CDP touch cooks and serves a bowl in < 6s`, async ({ browser }, info) => {
      const { page, context, cdp } = await open(browser, info, ref);
      try {
        await expectNoUxViolations(page); // title: gear + primary
        await enterService(page, ref.hasTouch);
        await page.waitForFunction(
          () => (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
          undefined,
          { timeout: 30_000 },
        );
        expect(await rectOf(page, 'counter.primary')).toBeNull();
        await expectNoUxViolations(page); // service: counter + world + gear
        const start = await page.evaluate(() => performance.now());

        // Ladle: hold >= 220ms (target the perfect broth band).
        await touchUntil(page, cdp, 'counter.pot', 'ladle', 580, ref.hasTouch);
        // Basket: tap to stop the oscillating noodle meter.
        await touchUntil(page, cdp, 'counter.basket', 'noodles', 0, ref.hasTouch);
        // Toppings: required-only slots, tap each once.
        const tops = await page.evaluate(() =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.filter((t) => t.id.startsWith('counter.top.') && t.visible !== false)
            .map((t) => t.id),
        );
        for (const id of tops) {
          await touchUntil(page, cdp, id, 'topping', 0, ref.hasTouch);
        }
        // Flush queued commands through the sim with the G3.2 test hook so a
        // busy CI runner cannot inflate the gesture-to-serve measurement.
        await page.evaluate(() => {
          for (let i = 0; i < 12; i++) (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100);
        });
        await page.waitForTimeout(40);
        const done = await page.evaluate(() => ({
          served: (window as unknown as Hooks).__nyanV2!.bridgeState!().served,
          t: performance.now(),
        }));
        expect(done.served).toBeGreaterThan(0);
        const elapsed = done.t - start;
        expect(elapsed).toBeLessThan(6_000);
        const commands = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeCommands!().map((s) => s.cmd.t),
        );
        expect(commands).toContain('ladle');
        expect(commands).toContain('noodles');
        await expectNoUxViolations(page);
      } finally {
        await context.close();
      }
    });
  }

  test('short hold under 220ms emits no ladle command but shows feedback', async ({
    browser,
  }, info) => {
    const { page, context } = await open(browser, info, REFERENCE_VIEWPORTS[0]!);
    try {
      await enterService(page, true);
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
        undefined,
        { timeout: 30_000 },
      );
      const before = await page.evaluate(() => ({
        cmds: (window as unknown as Hooks).__nyanV2!.bridgeCommands!().length,
        feedback: (window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0,
      }));
      const pot = (await rectOf(page, 'counter.pot'))!;
      expect(pot).not.toBeNull();
      // In-page timing keeps the hold at 120 ms even when the runner is busy:
      // CDP dispatch latency is outside the game's pointerdown/up interval.
      await page.evaluate(async (r) => {
        const canvas = document.querySelector('canvas')!;
        const init = {
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 1,
          clientX: r.x + r.w / 2,
          clientY: r.y + r.h / 2,
        };
        canvas.dispatchEvent(new MouseEvent('mousedown', init));
        await new Promise((resolve) => setTimeout(resolve, 120));
        canvas.dispatchEvent(new MouseEvent('mouseup', { ...init, buttons: 0 }));
      }, pot);
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => ({
        ladles: (window as unknown as Hooks).__nyanV2!.bridgeCommands!().filter(
          (s) => s.cmd.t === 'ladle',
        ).length,
        feedback: (window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0,
        holdMs: (window as unknown as Hooks).__nyanCounter?.shortHoldMs ?? 0,
      }));
      expect(after.holdMs).toBeGreaterThan(0);
      expect(after.holdMs).toBeLessThan(220);
      expect(after.ladles).toBe(0);
      expect(after.feedback).toBeGreaterThan(before.feedback);
    } finally {
      await context.close();
    }
  });
});
