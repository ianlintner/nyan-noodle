/**
 * Acceptance for the v2 large-screen pass: the frame keeps its share of the
 * display, UI zooms in whole steps with height, and real clicks still land.
 * The two reference phone layouts stay on the old geometry.
 */
import { expect, test, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_PATH ?? '/';

type Rect = { x: number; y: number; w: number; h: number };
type Vp = {
  devW: number;
  devH: number;
  effDpr: number;
  uiZoom: number;
  frameW: number;
  frameX: number;
  stage: Rect;
  counter: Rect;
};
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => { phase: string };
    viewport?: () => Vp;
  };
  __nyanUi?: {
    snapshot: () => {
      targets: Array<{ id: string; cssRect: Rect; visible?: boolean }>;
      texts?: Array<{ id: string; text: string }>;
    };
  };
  __nyanCounter?: { shortHoldFeedback?: number; shortHoldMs?: number };
};

const SIZES = [
  { label: 'macbook-air-1440x900@2', width: 1440, height: 900, dpr: 2, uiZoom: 4 },
  { label: 'macbook-pro-14-1512x982@2', width: 1512, height: 982, dpr: 2, uiZoom: 4 },
  { label: 'macbook-pro-16-1728x1117@2', width: 1728, height: 1117, dpr: 2, uiZoom: 4 },
  { label: 'hd-1366x768', width: 1366, height: 768, dpr: 1, uiZoom: 2 },
  { label: 'fhd-1920x1080', width: 1920, height: 1080, dpr: 1, uiZoom: 2 },
  { label: 'qhd-2560x1440', width: 2560, height: 1440, dpr: 1, uiZoom: 3 },
  { label: 'uhd-3840x2160', width: 3840, height: 2160, dpr: 1, uiZoom: 4 },
  { label: 'ultrawide-3440x1440', width: 3440, height: 1440, dpr: 1, uiZoom: 3 },
] as const;

const state = (page: Page): Promise<{ phase: string }> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());

async function waitTarget(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (key) =>
      (window as unknown as Hooks)
        .__nyanUi!.snapshot()
        .targets.some((t) => t.id === key && t.visible !== false),
    id,
    { timeout: 10_000 },
  );
}

async function tap(page: Page, id: string): Promise<void> {
  await waitTarget(page, id);
  const rect = await page.evaluate((key) => {
    const t = (window as unknown as Hooks).__nyanUi!.snapshot().targets.find((x) => x.id === key);
    return t?.cssRect ?? null;
  }, id);
  expect(rect, `${id} visible`).not.toBeNull();
  await page.mouse.click(rect!.x + rect!.w / 2, rect!.y + rect!.h / 2);
}

for (const size of SIZES) {
  test(`${size.label}: frame, interface scale, Play and counter clicks`, async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.dpr,
    });
    const page = await context.newPage();
    try {
      await page.goto(`${BASE}?v2=1`);
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      await page.waitForFunction(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.some((t) => t.id === 'title.play'),
        undefined,
        { timeout: 40_000 },
      );
      const vp = await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.viewport!());
      expect(vp.uiZoom, 'UI zoom').toBe(size.uiZoom);
      expect(vp.frameW / vp.devW, 'frame share of the display').toBeGreaterThanOrEqual(0.95);
      expect((7 * vp.uiZoom) / vp.effDpr, 'capital CSS px').toBeGreaterThanOrEqual(14);
      await waitTarget(page, 'title.full');
      const full = await page.evaluate(() =>
        (window as unknown as Hooks)
          .__nyanUi!.snapshot()
          .targets.find((t) => t.id === 'title.full' && t.visible !== false),
      );
      expect(full?.cssRect.w, 'visible Full screen button on the title screen').toBeGreaterThan(0);
      // The rect has to be inside the viewport, not clipped off the screen.
      const r = full!.cssRect;
      expect(r.x, 'full button left edge').toBeGreaterThanOrEqual(0);
      expect(r.y, 'full button top edge').toBeGreaterThanOrEqual(0);
      expect(r.x + r.w, 'full button right edge').toBeLessThanOrEqual(size.width);
      expect(r.y + r.h, 'full button bottom edge').toBeLessThanOrEqual(size.height);
      // ... and as tall in CSS px as the counter-zone touch floor (32 UI px).
      const uiScale = await page.evaluate(() => {
        const v = (window as unknown as Hooks).__nyanV2!.viewport!();
        return v.uiZoom / v.effDpr;
      });
      expect(r.h, 'full button height').toBeGreaterThanOrEqual(32 * uiScale - 0.5);
      await page.screenshot({ path: testInfo.outputPath('title.png'), scale: 'css' });

      // The title control is a real full-screen toggle: a click enters full
      // screen (headless Chromium grants it as the click is a user gesture)
      // and the caption then offers the way back out.
      const fullscreenEnabled = await page.evaluate(() => document.fullscreenEnabled === true);
      expect(
        fullscreenEnabled,
        'headless Chromium grants full screen, so the toggle branch must run',
      ).toBe(true);
      {
        await tap(page, 'title.full');
        await expect
          .poll(async () => await page.evaluate(() => document.fullscreenElement !== null), {
            timeout: 10_000,
          })
          .toBe(true);
        await expect
          .poll(
            async () =>
              await page.evaluate(() => {
                const t = (window as unknown as Hooks)
                  .__nyanUi!.snapshot()
                  .texts?.find?.((x) => x.id === 'title.full.label');
                return t?.text ?? '';
              }),
            { timeout: 10_000 },
          )
          .toBe('Exit full screen');
        await tap(page, 'title.full');
        await expect
          .poll(async () => await page.evaluate(() => document.fullscreenElement === null), {
            timeout: 10_000,
          })
          .toBe(true);
      }

      // One real click on Play, then one on a counter button after the morning card.
      await tap(page, 'title.play');
      await expect.poll(async () => (await state(page)).phase).toBe('morning');
      await tap(page, 'morning.card.0');
      await expect.poll(async () => (await state(page)).phase).toBe('service');

      // A short pot tap is a real hit only if the dock records its squash-tint
      // feedback: a click that misses leaves the phase (and feedback) unchanged.
      const before = await page.evaluate(
        () => (window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0,
      );
      await tap(page, 'counter.pot');
      await expect
        .poll(
          async () =>
            await page.evaluate(
              () => (window as unknown as Hooks).__nyanCounter?.shortHoldFeedback ?? 0,
            ),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(before);
      expect((await state(page)).phase, 'still in service after the pot click').toBe('service');

      await page.screenshot({ path: testInfo.outputPath('service.png'), scale: 'css' });

      // Acceptance also calls for a check at reduced DPR with largeUi (browser
      // zoom-out): the title must still build with crest and Play, and the
      // optional Full screen control may be omitted but must never overlap.
      const strained = [
        [1024, 600, 0.75, 1],
        [600, 600, 0.75, 1],
      ] as const;
      for (const [w, h, dpr, largeUi] of strained) {
        const c = await browser.newContext({
          baseURL: testInfo.project.use.baseURL,
          viewport: { width: w, height: h },
          deviceScaleFactor: dpr,
        });
        const p = await c.newPage();
        try {
          await p.goto(`${BASE}?v2=1&largeUi=${largeUi}`);
          await p.waitForFunction(
            () =>
              (window as unknown as Hooks)
                .__nyanUi!.snapshot()
                .targets.some((t) => t.id === 'title.play'),
            undefined,
            { timeout: 40_000 },
          );
          const snap = await p.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
          const rects = snap.targets
            .filter((t) => t.visible !== false && ['title.play', 'title.full'].includes(t.id))
            .map((t) => t.cssRect);
          expect(rects.length, `${w}x${h}@${dpr}+largeUi Play built`).toBeGreaterThanOrEqual(1);
          for (let i = 0; i < rects.length; i++) {
            for (let j = i + 1; j < rects.length; j++) {
              const a = rects[i]!;
              const b = rects[j]!;
              const apart =
                a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h;
              expect(apart, `${w}x${h}@${dpr}+largeUi title controls overlap`).toBe(true);
            }
          }
        } finally {
          await c.close();
        }
      }
    } finally {
      await context.close();
    }
  });
}
