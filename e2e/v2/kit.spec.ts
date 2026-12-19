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
    hitSize: () => { w: number; h: number; displayW: number; displayH: number };
    visualSize: () => { displayW: number; displayH: number };
    clicks: () => number;
    /** Hidden-label and word-count regression probe (G1.5 review). */
    pill: () => {
      setVisible(v: boolean): void;
      setLabel(t: string): void;
    };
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

  test('an edge press squashes only the visual and fires onClick on release', async ({
    browser,
  }, testInfo) => {
    // Non-reduced mode: the squash tween exists only here, so this test fails
    // against the old implementation that scaled the registered hit target.
    const { page, context } = await open(browser, testInfo, 'phone-portrait', false);
    try {
      const target = await page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.find((t) => t.id === 'kit.a.primary')!.cssRect,
      );
      const before = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize());
      const clicksBefore = await page.evaluate(() =>
        (window as unknown as Hooks).__nyanKit!.clicks(),
      );
      await page.mouse.move(target.x + target.w - 1, target.y + target.h / 2);
      await page.mouse.down();
      // Wait for the press to reach the scene: the visual skin must be squashed
      // while the registered hit box keeps its original dimensions.
      await page.waitForFunction(
        (w: number) =>
          (window as unknown as Hooks).__nyanKit!.visualSize().displayW < w &&
          (window as unknown as Hooks).__nyanKit!.hitSize().displayW === w,
        before.w,
        { timeout: 5_000 },
      );
      const pressed = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize());
      expect(pressed).toEqual(before);
      await page.mouse.up();
      await page.waitForFunction(
        (n: number) => (window as unknown as Hooks).__nyanKit!.clicks() === n + 1,
        clicksBefore,
        { timeout: 5_000 },
      );
      const released = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize());
      expect(released).toEqual(before);
      expect(released.displayW).toBe(before.w);
      expect(released.displayH).toBe(before.h);
    } finally {
      await context.close();
    }
  });

  test('drag-off cancels the press and a release from elsewhere is not a click', async ({
    browser,
  }, testInfo) => {
    const { page, context } = await open(browser, testInfo, 'phone-portrait', false);
    try {
      const rect = await page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.find((t) => t.id === 'kit.a.primary')!.cssRect,
      );
      const uiW = (await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize())).w;
      const clicks = () => page.evaluate(() => (window as unknown as Hooks).__nyanKit!.clicks());
      const start = await clicks();
      // Press outside the button and release over it: no click.
      await page.mouse.move(rect.x + rect.w / 2, rect.y - 20);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h / 2);
      await page.mouse.up();
      expect(await clicks()).toBe(start);
      // Down on the button, drag off, then release: no click and no stuck squash.
      await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h / 2);
      await page.mouse.down();
      await page.waitForFunction(
        (w: number) => (window as unknown as Hooks).__nyanKit!.visualSize().displayW < w,
        uiW,
      );
      await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h + 12);
      await page.mouse.up();
      await page.waitForFunction(
        (w: number) => (window as unknown as Hooks).__nyanKit!.visualSize().displayW === w,
        uiW,
      );
      expect(await clicks()).toBe(start);
    } finally {
      await context.close();
    }
  });

  test('a live reduced-motion change reaches the button tokens', async ({ browser }, testInfo) => {
    const { page, context } = await open(browser, testInfo, 'desktop-1920', false);
    try {
      expect(
        (await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.motion())).reduced,
      ).toBe(false);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(
        () =>
          (window as unknown as Hooks).__nyanKit!.motion().reduced &&
          (window as unknown as Hooks).__nyanUi!.snapshot().reducedMotion,
        undefined,
        { timeout: 10_000 },
      );
      const motion = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.motion());
      expect(motion).toMatchObject({ fadeMs: 120, pressEase: 'Linear', pressDownMs: 120 });
    } finally {
      await context.close();
    }
  });

  test('rotation re-lays out the gallery inside the new viewport', async ({
    browser,
  }, testInfo) => {
    const { page, context } = await open(browser, testInfo, 'phone-portrait', false);
    try {
      const layout = (await page.evaluate(() =>
        (window as unknown as Hooks).__nyanKit!.layout(),
      )) as { mode: string };
      expect(layout.mode).toBe('stacked');
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(
        () =>
          ((window as unknown as Hooks).__nyanKit!.layout() as { mode: string } | undefined)
            ?.mode === 'side',
        undefined,
        { timeout: 15_000 },
      );
      const snap = await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
      const toast = snap.targets.find((t) => t.id === 'kit.a.primary')!.cssRect;
      expect(toast.y + toast.h).toBeLessThanOrEqual(snap.cssH - snap.safe.bottom + 0.001);
      for (const t of snap.targets) {
        expect(t.cssRect.y + t.cssRect.h, `${t.id} bottom`).toBeLessThanOrEqual(
          snap.cssH - snap.safe.bottom + 0.001,
        );
      }
      const copy = snap.copy.find((c) => c.id === 'kit.a.toast')!;
      expect(copy.cssRect.y + copy.cssRect.h).toBeLessThanOrEqual(
        snap.cssH - snap.safe.bottom + 0.001,
      );
    } finally {
      await context.close();
    }
  });

  test('an unrelated mouse-button release is not a click', async ({ browser }, testInfo) => {
    const { page, context } = await open(browser, testInfo, 'desktop-1920', false);
    try {
      const rect = await page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.find((t) => t.id === 'kit.a.primary')!.cssRect,
      );
      const cx = rect.x + rect.w / 2;
      const cy = rect.y + rect.h / 2;
      const clicks = () => page.evaluate(() => (window as unknown as Hooks).__nyanKit!.clicks());
      const start = await clicks();
      const cdp = await context.newCDPSession(page);
      // Hold left on the button, then press and release middle without releasing left.
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: cx,
        y: cy,
        button: 'middle',
        buttons: 5,
        clickCount: 1,
      });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: cx,
        y: cy,
        button: 'middle',
        buttons: 1,
        clickCount: 1,
      });
      await page.waitForTimeout(150);
      expect(await clicks(), 'middle release').toBe(start);
      // The original left release still completes the press exactly once.
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
      await page.waitForFunction(
        (n: number) => (window as unknown as Hooks).__nyanKit!.clicks() === n + 1,
        start,
      );
      expect(await clicks()).toBe(start + 1);
    } finally {
      await context.close();
    }
  });

  test('updating a hidden pill keeps it hidden and refreshes its word count', async ({
    browser,
  }, testInfo) => {
    const { page, context } = await open(browser, testInfo, 'desktop-1920', false);
    try {
      const before = await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
      expect(before.targets.find((t) => t.id === 'kit.a.pill')?.words).toBe(2);
      await page.evaluate(() => {
        (window as unknown as Hooks).__nyanKit!.pill().setVisible(false);
        (window as unknown as Hooks).__nyanKit!.pill().setLabel('one two three four');
      });
      const after = await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
      expect(after.targets.find((t) => t.id === 'kit.a.pill')).toBeUndefined();
      expect(after.texts.find((t) => t.id === 'kit.a.pill.label')).toBeUndefined();
      await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.pill().setVisible(true));
      const shown = await page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
      expect(shown.texts.find((t) => t.id === 'kit.a.pill.label')?.text).toBe('one two three four');
      expect(shown.targets.find((t) => t.id === 'kit.a.pill')?.words).toBe(4);
    } finally {
      await context.close();
    }
  });
});
