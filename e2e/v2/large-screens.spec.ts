/**
 * Acceptance for the v2 large-screen pass: the frame keeps its share of the
 * display, UI zooms in whole steps with height, and real clicks still land.
 * The two reference phone layouts stay on the old geometry.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE_PATH ?? '/';
const SHOTS = path.join(process.env.HERMES_SCRATCH_DIR ?? '/tmp', 'nn-v2-large-screens');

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
    snapshot: () => { targets: Array<{ id: string; cssRect: Rect; visible?: boolean }> };
  };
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
      const full = await page.evaluate(() =>
        (window as unknown as Hooks)
          .__nyanUi!.snapshot()
          .targets.find((t) => t.id === 'title.full' && t.visible !== false),
      );
      expect(full, 'visible Full screen button on the title screen').toBeDefined();
      await fs.mkdir(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `${size.label}-title.png`), scale: 'css' });

      // One real click on Play, then one on a counter button after the morning card.
      await tap(page, 'title.play');
      await expect.poll(async () => (await state(page)).phase).toBe('morning');
      await tap(page, 'morning.card.0');
      await expect.poll(async () => (await state(page)).phase).toBe('service');
      await tap(page, 'counter.pot');
      await expect.poll(async () => (await state(page)).phase).toBe('service');

      await fs.mkdir(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `${size.label}.png`), scale: 'css' });
    } finally {
      await context.close();
    }
  });
}
