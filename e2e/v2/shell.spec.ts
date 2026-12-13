import path from 'node:path';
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
/** Cart zoom from the G1.2 reference table, keyed by viewport label. */
const CART_ZOOM: Record<string, number> = {
  'phone-portrait': 5,
  'phone-android': 3,
  'phone-landscape': 3,
  'tablet-portrait': 4,
  'desktop-1366': 2,
  'desktop-1920': 3,
  'desktop-2560': 5,
};
/** Same table keyed by the rotation test's size steps (DPR stays 3). */
const CART_ZOOM_BY_SIZE: Record<string, number> = {
  '844x390': 3,
  '390x844': 5,
  '1366x768': 4,
  '360x640': 3,
  '1920x1080': 5,
  '820x1180': 3,
  '2560x1440': 7,
};

type Vp = {
  devW: number;
  devH: number;
  effDpr: number;
  uiZoom: number;
  family: string;
};
type Hook = {
  sceneStarts: number;
  cameraZoom: () => number;
  cameraScroll: () => { x: number; y: number };
  uiCamera: () => { zoom: number; scrollX: number; scrollY: number; active: string[] };
  viewport: () => Vp;
};
type WindowHooks = {
  __nyanV2?: Hook;
  __nyan?: unknown;
  __nyanSession?: unknown;
};

async function open(
  browser: Browser,
  testInfo: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
): Promise<{
  page: Page;
  context: BrowserContext;
}> {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}?v2=1`);
  await page.waitForFunction(
    () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

/** Coverage in CSS px, computed from the actual canvas rect and visual viewport. */
async function coverage(
  page: Page,
): Promise<{ ratio: number; edges: number[]; cssW: number; cssH: number; dpr: number; vp: Vp }> {
  return page.evaluate(() => {
    const w = window as unknown as WindowHooks;
    const vp = w.__nyanV2!.viewport();
    const vvW = window.visualViewport?.width ?? window.innerWidth;
    const vvH = window.visualViewport?.height ?? window.innerHeight;
    const rect = document.querySelector('canvas')!.getBoundingClientRect();
    const ratio = (rect.width * rect.height) / (vvW * vvH);
    const edges = [rect.left, rect.top, vvW - rect.right, vvH - rect.bottom].map(Math.abs);
    return { ratio, edges, cssW: rect.width, cssH: rect.height, dpr: window.devicePixelRatio, vp };
  });
}

/** Backing store must be round(css * dpr) at full resolution, regardless of the model. */
async function expectFullResCanvas(page: Page, cssW: number, cssH: number): Promise<void> {
  const measured = await coverage(page);
  for (const edge of measured.edges) expect(edge).toBeLessThanOrEqual(1);
  expect(measured.ratio).toBeGreaterThanOrEqual(0.995);
  expect([measured.cssW, measured.cssH]).toEqual([cssW, cssH]);
  const canvas = await page.locator('canvas').evaluate((el) => ({
    width: (el as HTMLCanvasElement).width,
    height: (el as HTMLCanvasElement).height,
  }));
  const rawW = Math.round(cssW * measured.dpr);
  const rawH = Math.round(cssH * measured.dpr);
  // Above the 8.3M device-pixel budget the model halves resolution on purpose.
  const factor = rawW * rawH > 8_300_000 ? 0.5 : 1;
  expect([canvas.width, canvas.height]).toEqual([
    Math.round(cssW * measured.dpr * factor),
    Math.round(cssH * measured.dpr * factor),
  ]);
  expect([canvas.width, canvas.height]).toEqual([measured.vp.devW, measured.vp.devH]);
}

test.describe('v2 full-bleed shell', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} device-pixel canvas and no classic boot`, async ({ browser }, testInfo) => {
      const { page, context } = await open(browser, testInfo, ref);
      try {
        await expectFullResCanvas(page, ref.viewport.width, ref.viewport.height);
        const hooks = await page.evaluate(() => {
          const w = window as unknown as WindowHooks;
          return { nyan: w.__nyan, session: w.__nyanSession, starts: w.__nyanV2?.sceneStarts };
        });
        expect(hooks.nyan).toBeUndefined();
        expect(hooks.session).toBeUndefined();
        expect(hooks.starts).toBe(1);
        const camera = await page.evaluate(() => {
          const w = window as unknown as WindowHooks;
          const zoom = w.__nyanV2!.cameraZoom();
          const scroll = w.__nyanV2!.cameraScroll();
          return {
            zoom,
            scroll,
            ui: w.__nyanV2!.uiCamera(),
            uiZoom: w.__nyanV2!.viewport().uiZoom,
          };
        });
        expect(camera.zoom).toBe(CART_ZOOM[ref.label]);
        expect(Number.isInteger(camera.zoom)).toBe(true);
        expect(Number.isInteger(camera.scroll.x * camera.zoom)).toBe(true);
        expect(Number.isInteger(camera.scroll.y * camera.zoom)).toBe(true);
        // World must boot before UiScene and stay under it in the active list.
        expect(camera.ui.active.indexOf('world')).toBeLessThan(camera.ui.active.indexOf('ui'));
        expect(camera.ui.zoom).toBe(camera.uiZoom);
        expect(camera.ui.scrollX).toBe(0);
        expect(camera.ui.scrollY).toBe(0);
        await page.screenshot({
          path: path.join('test-results', 'v2-shell', `${ref.label}--v2-shell.png`),
        });
      } finally {
        await context.close();
      }
    });
  }

  test('rotation re-lays out in place without restarting the scene', async ({
    browser,
  }, testInfo) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, testInfo, ref);
    try {
      for (const size of [
        { width: 844, height: 390 },
        { width: 390, height: 844 },
        { width: 1366, height: 768 },
        { width: 360, height: 640 },
        { width: 1920, height: 1080 },
        { width: 820, height: 1180 },
        { width: 2560, height: 1440 },
      ]) {
        await page.setViewportSize(size);
        await page.waitForFunction(
          ({ w, h }) => {
            const hook = (window as unknown as WindowHooks).__nyanV2!;
            const vvW = window.visualViewport?.width ?? window.innerWidth;
            const vvH = window.visualViewport?.height ?? window.innerHeight;
            return (
              Math.round(vvW) === w &&
              Math.round(vvH) === h &&
              Math.round(hook.viewport().devW) === Math.round(w * hook.viewport().effDpr)
            );
          },
          { w: size.width, h: size.height },
          { timeout: 10_000 },
        );
        await expectFullResCanvas(page, size.width, size.height);
        const after = await page.evaluate(() => {
          const h = (window as unknown as WindowHooks).__nyanV2!;
          const z = h.cameraZoom();
          const s = h.cameraScroll();
          return { starts: h.sceneStarts, z, sx: s.x * z, sy: s.y * z };
        });
        expect(after.starts).toBe(1);
        expect(after.z).toBe(CART_ZOOM_BY_SIZE[`${size.width}x${size.height}`]);
        expect(Number.isInteger(after.sx)).toBe(true);
        expect(Number.isInteger(after.sy)).toBe(true);
      }
    } finally {
      await context.close();
    }
  });

  test('fractional DPR pins the CSS box exactly (412x915@2.625)', async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 412, height: 915 },
      deviceScaleFactor: 2.625,
      hasTouch: true,
    });
    try {
      const page = await context.newPage();
      await page.goto(`${BASE}?v2=1`);
      await page.waitForFunction(
        () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      await expectFullResCanvas(page, 412, 915);
      expect(
        await page.evaluate(() => (window as unknown as WindowHooks).__nyanV2!.viewport().effDpr),
      ).toBeCloseTo(2.62621, 4);
    } finally {
      await context.close();
    }
  });

  test('grand-hall room is honoured by ?room=grand-hall', async ({ browser }, testInfo) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: ref.viewport,
      deviceScaleFactor: ref.deviceScaleFactor,
      hasTouch: ref.hasTouch,
    });
    try {
      const page = await context.newPage();
      await page.goto(`${BASE}?v2=1&room=grand-hall`);
      await page.waitForFunction(
        () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      const camera = await page.evaluate(() => {
        const h = (window as unknown as WindowHooks).__nyanV2!;
        return { z: h.cameraZoom(), scroll: h.cameraScroll() };
      });
      expect(camera.z).toBe(2);
      expect(camera.scroll.x).toBeCloseTo(-4.5, 5);
      expect(camera.scroll.y).toBeCloseTo(-110.5, 5);
      expect(Number.isInteger(camera.scroll.x * camera.z)).toBe(true);
      expect(Number.isInteger(camera.scroll.y * camera.z)).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('default URL boots classic and never installs the v2 hook', async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1366, height: 768 },
      deviceScaleFactor: 1,
      hasTouch: false,
    });
    try {
      const page = await context.newPage();
      await page.goto(BASE);
      await page.waitForFunction(
        () => (window as unknown as WindowHooks).__nyan !== undefined,
        undefined,
        { timeout: 40_000 },
      );
      const hooks = await page.evaluate(() => {
        const w = window as unknown as WindowHooks;
        return { nyan: w.__nyan !== undefined, v2: w.__nyanV2 };
      });
      expect(hooks.nyan).toBe(true);
      expect(hooks.v2).toBeUndefined();
    } finally {
      await context.close();
    }
  });
});
