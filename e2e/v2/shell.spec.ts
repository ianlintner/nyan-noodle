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
async function coverage(page: Page): Promise<{ ratio: number; vp: Vp }> {
  return page.evaluate(() => {
    const w = window as unknown as WindowHooks;
    const vp = w.__nyanV2!.viewport();
    const vvW = window.visualViewport?.width ?? window.innerWidth;
    const vvH = window.visualViewport?.height ?? window.innerHeight;
    const rect = document.querySelector('canvas')!.getBoundingClientRect();
    const ratio = (rect.width * rect.height) / (vvW * vvH);
    const edges = [rect.left, rect.top, vvW - rect.right, vvH - rect.bottom].map(Math.abs);
    return { ratio: edges.every((e) => e <= 1) ? ratio : 0, vp };
  });
}

test.describe('v2 full-bleed shell', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} device-pixel canvas and no classic boot`, async ({ browser }, testInfo) => {
      const { page, context } = await open(browser, testInfo, ref);
      try {
        const { ratio, vp } = await coverage(page);
        expect(ratio).toBeGreaterThanOrEqual(0.995);
        const canvas = await page.locator('canvas').evaluate((el) => ({
          width: (el as HTMLCanvasElement).width,
          height: (el as HTMLCanvasElement).height,
        }));
        expect(canvas.width).toBe(vp.devW);
        expect(canvas.height).toBe(vp.devH);
        const hooks = await page.evaluate(() => {
          const w = window as unknown as WindowHooks;
          return { nyan: w.__nyan, session: w.__nyanSession, starts: w.__nyanV2?.sceneStarts };
        });
        expect(hooks.nyan).toBeUndefined();
        expect(hooks.session).toBeUndefined();
        expect(hooks.starts).toBe(1);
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
        const { ratio, vp } = await coverage(page);
        expect(ratio, JSON.stringify(size)).toBeGreaterThanOrEqual(0.995);
        const canvas = await page.locator('canvas').evaluate((el) => ({
          width: (el as HTMLCanvasElement).width,
          height: (el as HTMLCanvasElement).height,
        }));
        expect(canvas.width, JSON.stringify(size)).toBe(vp.devW);
        expect(canvas.height, JSON.stringify(size)).toBe(vp.devH);
        expect(
          await page.evaluate(() => (window as unknown as WindowHooks).__nyanV2!.sceneStarts),
        ).toBe(1);
      }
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
