/** G1.5 gallery UX lints: one test per viewport, both motion modes. */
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

const BASE_PATH = process.env.E2E_BASE_PATH ?? '/';
type Rect = { x: number; y: number; w: number; h: number };
type Snapshot = {
  coverage: number;
  cssW: number;
  cssH: number;
  uiZoom: number;
  safe: { top: number; right: number; bottom: number; left: number };
  reducedMotion: boolean;
  targets: Array<{
    id: string;
    group: string;
    zone: string;
    uiW: number;
    uiH: number;
    cssRect: Rect;
    words: number;
  }>;
  copy: Array<{ id: string; kind: string; words: number; cssRect: Rect }>;
  texts: Array<{ id: string; text: string; capHeightCss: number; cssRect: Rect }>;
};
type Hooks = {
  __nyanUi?: { snapshot: () => Snapshot };
  __nyanV2?: { sceneStarts: number; viewport: () => { family: string } };
  __nyanKit?: {
    layout: () => unknown;
    motion: () => { reduced: boolean; fadeMs: number; pressEase: string; pressDownMs: number };
  };
};

async function open(
  browser: Browser,
  testInfo: TestInfo,
  label: string,
  reduced: boolean,
): Promise<{ page: Page; context: BrowserContext }> {
  const ref = REFERENCE_VIEWPORTS.find((r) => r.label === label)!;
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${BASE_PATH}?v2=1&scene=kit`);
  await page.waitForFunction(
    () =>
      (window as unknown as Hooks).__nyanUi !== undefined &&
      (window as unknown as Hooks).__nyanV2?.sceneStarts === 1 &&
      (window as unknown as Hooks).__nyanKit?.layout() !== undefined,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

async function expectKitLints(page: Page, reduced: boolean): Promise<void> {
  const snap = await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
  expect(snap.coverage).toBeGreaterThanOrEqual(0.995);
  expect(snap.reducedMotion).toBe(reduced);
  // F6: the audit flag and the actual button tween tokens must agree.
  const motion = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.motion());
  expect(motion.reduced, 'button motion tokens').toBe(reduced);
  expect(motion.fadeMs, 'button fade token').toBe(reduced ? 120 : 0);
  expect(motion.pressEase, 'button ease token').toBe(reduced ? 'Linear' : 'Back.easeOut');
  expect(motion.pressDownMs, 'button press-down token').toBe(reduced ? 120 : 70);
  expect(snap.targets.length).toBeGreaterThan(0);
  expect(snap.targets.length).toBeLessThanOrEqual(12);
  for (const t of snap.targets) {
    expect(t.words, `${t.id} words`).toBeLessThanOrEqual(3);
    expect(t.cssRect.w, `${t.id} w`).toBeGreaterThan(0);
    expect(t.cssRect.h, `${t.id} h`).toBeGreaterThan(0);
    expect(t.cssRect.x, `${t.id} safe left`).toBeGreaterThanOrEqual(snap.safe.left - 0.001);
    expect(t.cssRect.y, `${t.id} safe top`).toBeGreaterThanOrEqual(snap.safe.top - 0.001);
    expect(t.cssRect.x + t.cssRect.w, `${t.id} safe right`).toBeLessThanOrEqual(
      snap.cssW - snap.safe.right + 0.001,
    );
    expect(t.cssRect.y + t.cssRect.h, `${t.id} safe bottom`).toBeLessThanOrEqual(
      snap.cssH - snap.safe.bottom + 0.001,
    );
  }
  for (let i = 0; i < snap.targets.length; i++) {
    for (let j = i + 1; j < snap.targets.length; j++) {
      const a = snap.targets[i]!;
      const b = snap.targets[j]!;
      expect(overlap(a.cssRect, b.cssRect), `${a.id}/${b.id} overlap`).toBe(false);
      expect(gap(a.cssRect, b.cssRect), `${a.id}/${b.id} gap`).toBeGreaterThanOrEqual(8);
    }
  }
  for (const c of snap.copy) expect(c.words, `${c.id} words`).toBeLessThanOrEqual(12);
  expect(snap.texts.length).toBeGreaterThanOrEqual(1);
  for (const t of snap.texts) {
    expect(t.text).not.toMatch(/\b(SPACE|ESC|ENTER|CLICK|SHIFT|CTRL|KEYS?)\b/i);
    expect(t.capHeightCss, `${t.id} U4`).toBeGreaterThanOrEqual(10.65);
  }
}

test.describe('v2 Kit A gallery', () => {
  for (const [label, shot] of [
    ['phone-portrait', 'phone-portrait--v2-kit.png'],
    ['desktop-1920', 'desktop-1920--v2-kit.png'],
  ] as const) {
    test(`${label} passes every UX lint in default and reduced-motion modes`, async ({
      browser,
    }, testInfo) => {
      for (const reduced of [false, true]) {
        const { page, context } = await open(browser, testInfo, label, reduced);
        try {
          await expectKitLints(page, reduced);
          if (!reduced) {
            await page.screenshot({ path: path.join('test-results', 'v2-kit', shot) });
          }
        } finally {
          await context.close();
        }
      }
    });
  }
});
