/** G3.3 counter proof: CDP touch cook flow, short-hold feedback and UX lints. */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
  type TestInfo,
} from '../browserTest';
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
    bridgeState?: () => {
      phase: string;
      served: number;
      waitingCats: number;
      firstServedAtMs: number | null;
    };
    bridgeCommands?: () => Stamped[];
    bridgeAdvance?: (ms: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
  __nyanCounter?: { shortHoldFeedback?: number; shortHoldMs?: number; firstGestureAtMs?: number };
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

/** Dispatch one real pointer gesture at an audited target rect. */
async function touchVerb(
  page: Page,
  cdp: CDPSession,
  r: Rect,
  holdMs = 0,
  hasTouch = true,
): Promise<void> {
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

async function expectNoUxViolations(page: Page): Promise<Target[]> {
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
  return visible;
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
        // Pot and basket occupy fixed slots for this order. Reuse their audited
        // rects so the driver isn't querying layout between every gesture.
        const targets = await expectNoUxViolations(page); // service: counter + world + gear
        const pot = targets.find((t) => t.id === 'counter.pot');
        const basket = targets.find((t) => t.id === 'counter.basket');
        expect(pot).toBeDefined();
        expect(basket).toBeDefined();
        // Ladle: hold >= 220ms (target the perfect broth band).
        await touchVerb(page, cdp, pot!.cssRect, 580, ref.hasTouch);
        // Basket: tap to stop the oscillating noodle meter.
        await touchVerb(page, cdp, basket!.cssRect, 0, ref.hasTouch);
        // Toppings: required-only slots, tap each once.
        const tops = await page.evaluate(() =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.filter((t) => t.id.startsWith('counter.top.') && t.visible !== false),
        );
        expect(tops.length).toBeGreaterThan(0);
        for (const top of tops) await touchVerb(page, cdp, top.cssRect, 0, ref.hasTouch);
        // Let the game serve on its own tick. Polling only synchronizes the read:
        // both endpoints are performance.now() stamps from the game, not the driver.
        await page.waitForFunction(
          () => (window as unknown as Hooks).__nyanV2!.bridgeState!().served > 0,
          undefined,
          { timeout: 6_000 },
        );
        const done = await page.evaluate(() => {
          const w = window as unknown as Hooks;
          const { served, firstServedAtMs } = w.__nyanV2!.bridgeState!();
          return { served, firstServedAtMs, first: w.__nyanCounter?.firstGestureAtMs ?? 0 };
        });
        expect(done.served).toBeGreaterThan(0);
        expect(done.first).toBeGreaterThan(0);
        expect(done.firstServedAtMs).toBeGreaterThan(done.first);
        const elapsed = done.firstServedAtMs! - done.first;
        expect(elapsed).toBeLessThan(6_000);
        const commands = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeCommands!().map((s) => s.cmd.t),
        );
        expect(commands).toContain('ladle');
        expect(commands).toContain('noodles');
        const firstLadle = commands.indexOf('ladle');
        const firstNoodles = commands.indexOf('noodles');
        expect(firstLadle).toBeGreaterThanOrEqual(0);
        expect(firstNoodles).toBeGreaterThan(firstLadle);
        expect(commands.filter((t) => t === 'ladle')).toHaveLength(1);
        expect(commands.filter((t) => t === 'noodles')).toHaveLength(1);
        expect(commands.filter((t) => t === 'topping').length).toBeGreaterThanOrEqual(1);
        expect(commands.indexOf('topping')).toBeGreaterThan(firstNoodles);
        await expectNoUxViolations(page);
      } finally {
        await context.close();
      }
    });
  }

  test('short hold under 220ms emits no ladle command but shows feedback', async ({
    browser,
  }, info) => {
    const { page, context, cdp } = await open(browser, info, REFERENCE_VIEWPORTS[0]!);
    try {
      await enterService(page, true);
      // A cat's arrival is paced by the sim clock, not by the host's frame
      // rate. Drive the existing test hook until a cat is actually waiting;
      // no wall-clock wait is involved, so a loaded host cannot stall setup.
      const waiting = await page.evaluate(() => {
        const v2 = (window as unknown as Hooks).__nyanV2!;
        for (let i = 0; i < 300 && v2.bridgeState!().waitingCats === 0; i++) v2.bridgeAdvance!(100);
        return v2.bridgeState!().waitingCats;
      });
      expect(waiting, 'a cat is waiting at the counter').toBeGreaterThan(0);
      // Focus a waiting cat with a real tap and flush the command through the
      // sim. CounterDock only ladles when a cat is focused with an empty pot;
      // a bare waiting cat is not enough, so establish that state explicitly.
      const catRect = await page.evaluate(() => {
        const w = window as unknown as Hooks;
        for (let i = 0; i < 4; i++) {
          const t = w
            .__nyanUi!.snapshot()
            .targets.find(
              (candidate) => candidate.id === `world.cat.${i}` && candidate.visible !== false,
            );
          if (t) return { ...t.cssRect, seat: i };
        }
        return null;
      });
      expect(catRect, 'a waiting cat seat is visible').not.toBeNull();
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          {
            x: Math.round(catRect!.x + catRect!.w / 2),
            y: Math.round(catRect!.y + catRect!.h / 2),
            radiusX: 4,
            radiusY: 4,
            force: 1,
          },
        ],
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100));
      const focusCmds = await page.evaluate(() =>
        (window as unknown as Hooks).__nyanV2!.bridgeCommands!().map((s) => s.cmd.t),
      );
      expect(focusCmds, 'the cat was focused before the pot was pressed').toContain('focus');
      const before = await page.evaluate(() => ({
        ladles: (window as unknown as Hooks).__nyanV2!.bridgeCommands!().filter(
          (s) => s.cmd.t === 'ladle',
        ).length,
        feedback: (window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0,
      }));
      const pot = (await rectOf(page, 'counter.pot'))!;
      expect(pot).not.toBeNull();
      const x = Math.round(pot.x + pot.w / 2);
      const y = Math.round(pot.y + pot.h / 2);
      // Press for real, wait until the game has recorded the pointerdown,
      // then set the release's clock to a known 120 ms after that recorded
      // instant. The assertion below checks the game's decision (feedback
      // and no ladle), not the value the test injected.
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }],
      });
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanCounter?.firstGestureAtMs !== undefined,
        undefined,
        { timeout: 5_000 },
      );
      const downAt = await page.evaluate(
        () => (window as unknown as Hooks).__nyanCounter!.firstGestureAtMs!,
      );
      await page.evaluate((at: number) => {
        const g = globalThis as typeof globalThis & {
          __origNow?: () => number;
          __holdNow?: boolean;
        };
        g.__origNow ??= performance.now.bind(performance);
        g.__holdNow = true;
        performance.now = () => (g.__holdNow ? at + 120 : g.__origNow!());
      }, downAt);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction(
        (n: number) => ((window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0) > n,
        before.feedback,
        { timeout: 5_000 },
      );
      await page.evaluate(() => {
        const g = globalThis as typeof globalThis & {
          __origNow?: () => number;
          __holdNow?: boolean;
        };
        g.__holdNow = false;
        performance.now = g.__origNow!;
      });
      // Queued commands only enter the log on a sim tick, so force one before
      // asserting that no ladle was queued.
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100));
      const after = await page.evaluate(() => ({
        ladles: (window as unknown as Hooks).__nyanV2!.bridgeCommands!().filter(
          (s) => s.cmd.t === 'ladle',
        ).length,
        feedback: (window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0,
        holdMs: (window as unknown as Hooks).__nyanCounter?.shortHoldMs ?? 0,
      }));
      expect(after.holdMs, 'the held pot reported a nonzero hold').toBeGreaterThan(0);
      expect(after.holdMs, 'the hold stayed below the 220ms ladle threshold').toBeLessThan(220);
      expect(after.ladles, 'a sub-220ms hold never ladles').toBe(before.ladles);
      expect(after.feedback, 'a sub-220ms hold shows squash-tint feedback').toBeGreaterThan(
        before.feedback,
      );
      // Positive control: with the same focus and clock discipline, a hold over
      // 220 ms must ladle. This keeps the test from passing when feedback and a
      // ladle are both emitted for a short hold, or when ladling is broken.
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }],
      });
      await page.waitForFunction(
        (prev: number) =>
          ((window as unknown as Hooks).__nyanCounter?.firstGestureAtMs ?? 0) > prev,
        downAt,
        { timeout: 5_000 },
      );
      const longDownAt = await page.evaluate(
        () => (window as unknown as Hooks).__nyanCounter!.firstGestureAtMs!,
      );
      await page.evaluate((at: number) => {
        const g = globalThis as typeof globalThis & {
          __origNow?: () => number;
          __holdNow?: boolean;
        };
        g.__origNow ??= performance.now.bind(performance);
        g.__holdNow = true;
        performance.now = () => (g.__holdNow ? at + 580 : g.__origNow!());
      }, longDownAt);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.evaluate(() => {
        const g = globalThis as typeof globalThis & {
          __origNow?: () => number;
          __holdNow?: boolean;
        };
        g.__holdNow = false;
        performance.now = g.__origNow!;
        (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100);
      });
      const controlLadles = await page.evaluate(
        () =>
          (window as unknown as Hooks).__nyanV2!.bridgeCommands!().filter(
            (s) => s.cmd.t === 'ladle',
          ).length,
      );
      expect(controlLadles, 'a 580ms hold ladles when a cat is focused').toBeGreaterThan(
        after.ladles,
      );
    } finally {
      await context.close();
    }
  });
});
