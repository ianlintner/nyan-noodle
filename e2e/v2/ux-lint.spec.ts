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
type Rect = { x: number; y: number; w: number; h: number };
type Snapshot = {
  coverage: number;
  cssW: number;
  cssH: number;
  uiZoom: number;
  dpr: number;
  family: string;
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
type Hooks = { __nyanUi?: { snapshot: () => Snapshot }; __nyanV2?: { sceneStarts: number } };

async function open(
  browser: Browser,
  testInfo: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
  query = '',
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}?v2=1${query}`);
  await page.waitForFunction(
    () =>
      (window as unknown as Hooks).__nyanUi !== undefined &&
      (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

/** Assert all binding UX lint rules on a loaded page. */
async function expectUxLints(page: Page, ref: (typeof REFERENCE_VIEWPORTS)[number]): Promise<void> {
  const hasTouch = ref.hasTouch;
  const { snap, canvas, vv } = await page.evaluate(() => {
    const w = window as unknown as Hooks;
    const rect = document.querySelector('canvas')!.getBoundingClientRect();
    const vvW = window.visualViewport?.width ?? window.innerWidth;
    const vvH = window.visualViewport?.height ?? window.innerHeight;
    return {
      snap: w.__nyanUi!.snapshot(),
      canvas: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
      vv: { w: vvW, h: vvH },
    };
  });

  // U1 full-bleed coverage, within 1 CSS px on each edge.
  expect(snap.coverage).toBeGreaterThanOrEqual(0.995);
  expect(snap.coverage).toBeCloseTo((canvas.w * canvas.h) / (vv.w * vv.h), 3);
  for (const edge of [
    Math.abs(canvas.x),
    Math.abs(canvas.y),
    Math.abs(vv.w - canvas.x - canvas.w),
    Math.abs(vv.h - canvas.y - canvas.h),
  ]) {
    expect(edge).toBeLessThanOrEqual(1);
  }
  expect([snap.cssW, snap.cssH]).toEqual([canvas.w, canvas.h]);

  // U3 touch geometry: no overlap, >= 8 CSS px between every visible target.
  expect(snap.targets.length).toBeGreaterThan(0);
  for (const t of snap.targets) {
    expect(t.words, `${t.id} words`).toBeLessThanOrEqual(3);
    // A degenerate rect must never satisfy the lint by having zero area.
    expect(Number.isFinite(t.cssRect.x), `${t.id} finite x`).toBe(true);
    expect(Number.isFinite(t.cssRect.y), `${t.id} finite y`).toBe(true);
    expect(t.cssRect.w, `${t.id} positive w`).toBeGreaterThan(0);
    expect(t.cssRect.h, `${t.id} positive h`).toBeGreaterThan(0);
    expect(t.cssRect.x, `${t.id} canvas left`).toBeGreaterThanOrEqual(0);
    expect(t.cssRect.y, `${t.id} canvas top`).toBeGreaterThanOrEqual(0);
    expect(t.cssRect.x + t.cssRect.w, `${t.id} canvas right`).toBeLessThanOrEqual(
      snap.cssW + 0.001,
    );
    expect(t.cssRect.y + t.cssRect.h, `${t.id} canvas bottom`).toBeLessThanOrEqual(
      snap.cssH + 0.001,
    );
    if (hasTouch) {
      expect(t.uiW, `${t.id} uiW`).toBeGreaterThanOrEqual(t.zone === 'counter' ? 32 : 30);
      expect(t.uiH, `${t.id} uiH`).toBeGreaterThanOrEqual(t.zone === 'counter' ? 32 : 30);
      expect(t.cssRect.w, `${t.id} cssW`).toBeGreaterThanOrEqual(45);
      expect(t.cssRect.h, `${t.id} cssH`).toBeGreaterThanOrEqual(45);
    }
  }
  for (let i = 0; i < snap.targets.length; i++) {
    for (let j = i + 1; j < snap.targets.length; j++) {
      const a = snap.targets[i]!;
      const b = snap.targets[j]!;
      expect(overlap(a.cssRect, b.cssRect), `${a.id} / ${b.id} overlap`).toBe(false);
      expect(gap(a.cssRect, b.cssRect), `${a.id} / ${b.id} gap`).toBeGreaterThanOrEqual(8);
    }
  }

  // U5 control count and U7 copy word limits.
  expect(snap.targets.length).toBeLessThanOrEqual(12);
  for (const c of snap.copy) expect(c.words).toBeLessThanOrEqual(12);

  // U11 safe area: zero intersection with all four inset bands.
  const bounds = {
    left: snap.safe.left,
    top: snap.safe.top,
    right: snap.cssW - snap.safe.right,
    bottom: snap.cssH - snap.safe.bottom,
  };
  for (const t of snap.targets) {
    const r = t.cssRect;
    expect(r.x, `${t.id} safe.left`).toBeGreaterThanOrEqual(bounds.left - 0.001);
    expect(r.y, `${t.id} safe.top`).toBeGreaterThanOrEqual(bounds.top - 0.001);
    expect(r.x + r.w, `${t.id} safe.right`).toBeLessThanOrEqual(bounds.right + 0.001);
    expect(r.y + r.h, `${t.id} safe.bottom`).toBeLessThanOrEqual(bounds.bottom + 0.001);
  }

  // U10 touch purity: no keyboard jargon in visible copy.
  expect(snap.texts.length).toBeGreaterThanOrEqual(1);
  for (const t of snap.texts) {
    expect(t.text).not.toMatch(/\b(SPACE|ESC|ENTER|CLICK|SHIFT|CTRL|KEYS?)\b/i);
  }

  // U4 typography: cap height floors by viewport class, measured in CSS px.
  const floor = ref.label.startsWith('phone') ? 10.65 : ref.label.startsWith('tablet') ? 13 : 14;
  const status = snap.texts.find((t) => t.id === 'hud.status');
  expect(status, 'hud.status text is registered').toBeDefined();
  expect(status!.text).toBe('Cart');
  expect(status!.capHeightCss, `U4 ${ref.label}`).toBeGreaterThanOrEqual(floor);
  for (const t of snap.texts) expect(t.capHeightCss, `U4 ${t.id}`).toBeGreaterThanOrEqual(floor);
}

test.describe('v2 binding UX lints', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} passes every binding UX lint`, async ({ browser }, testInfo) => {
      const { page, context } = await open(browser, testInfo, ref);
      try {
        await expectUxLints(page, ref);
        expect(
          (await page.evaluate(() => (window as unknown as Hooks).__nyanV2!)).sceneStarts,
        ).toBe(1);
      } finally {
        await context.close();
      }
    });
  }

  for (const ref of REFERENCE_VIEWPORTS.filter((r) =>
    ['phone-portrait', 'phone-landscape'].includes(r.label),
  )) {
    test(`${ref.label} injected 59px/34px safe area passes U11`, async ({ browser }, testInfo) => {
      const { page, context } = await open(browser, testInfo, ref, '&safeTop=59&safeBottom=34');
      try {
        const safe = await page.evaluate(
          () => (window as unknown as Hooks).__nyanUi!.snapshot().safe,
        );
        expect(safe.top).toBe(59);
        expect(safe.bottom).toBe(34);
        await expectUxLints(page, ref);
      } finally {
        await context.close();
      }
    });
  }

  test('reducedMotion flag is reflected in the snapshot', async ({ browser }, testInfo) => {
    const { page, context } = await open(
      browser,
      testInfo,
      REFERENCE_VIEWPORTS[4]!,
      '&reducedMotion=1',
    );
    try {
      expect(
        await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot().reducedMotion),
      ).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('snapshot geometry survives rotation without scene restart', async ({
    browser,
  }, testInfo) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, testInfo, ref);
    try {
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(() => {
        const s = (window as unknown as Hooks).__nyanUi!.snapshot();
        return Math.round(s.cssW) === 844 && Math.round(s.cssH) === 390;
      });
      await expectUxLints(page, ref);
      expect((await page.evaluate(() => (window as unknown as Hooks).__nyanV2!)).sceneStarts).toBe(
        1,
      );
      await page.screenshot({ path: path.join('test-results', 'v2-ux-lint', 'rotation.png') });
    } finally {
      await context.close();
    }
  });
});
