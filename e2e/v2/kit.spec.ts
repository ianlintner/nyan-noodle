/** v2 kit gallery: G1.5 Kit A regressions and G1.6 tabs/gestures/overlays. */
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
  safe: { top: number; right: number; bottom: number; left: number };
  reducedMotion: boolean;
  // prettier-ignore
  targets: Array<{
    id: string; group: string; zone: string; uiW: number; uiH: number; cssRect: Rect; words: number;
  }>;
  copy: Array<{ id: string; kind: string; words: number; cssRect: Rect }>;
  texts: Array<{ id: string; text: string; capHeightCss: number; cssRect: Rect }>;
};
// prettier-ignore
type KitHookState = { sheetOpen?: () => boolean; modalOpen?: () => boolean; holdCount?: () => number; dragCount?: () => number; swipeCount?: () => number };
type Hooks = {
  __nyanUi?: { snapshot: () => Snapshot };
  __nyanV2?: { sceneStarts: number };
  __nyanKit?: KitHookState & {
    layout: () => unknown;
    motion: () => { reduced: boolean; fadeMs: number; pressEase: string; pressDownMs: number };
    hitSize: () => { w: number; h: number; displayW: number; displayH: number };
    visualSize: () => { displayW: number; displayH: number };
    clicks: () => number;
    pill: () => { setVisible(v: boolean): void; setLabel(t: string): void };
    tab?: () => 'Kit A' | 'Kit B';
  };
};
// prettier-ignore
async function open(browser: Browser, testInfo: TestInfo, label: string, reduced = false): Promise<{ page: Page; context: BrowserContext }> {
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
    () => (window as unknown as Hooks).__nyanKit?.layout() !== undefined,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}
async function withPage(
  browser: Browser,
  testInfo: TestInfo,
  label: string,
  fn: (page: Page) => Promise<void>,
  reduced = false,
): Promise<void> {
  const { page, context } = await open(browser, testInfo, label, reduced);
  try {
    await fn(page);
  } finally {
    await context.close();
  }
}

const snap = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
const kit = <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
  page.evaluate(
    (s: { name: string; args: unknown[] }) =>
      ((window as unknown as Hooks).__nyanKit as unknown as Record<string, (...a: unknown[]) => T>)[
        s.name
      ]!(...s.args),
    { name, args },
  );

const rect = async (page: Page, id: string): Promise<Rect> =>
  (await snap(page)).targets.find((t) => t.id === id)!.cssRect;
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);
/** All binding UX lints on the currently visible screen. */
async function expectLints(page: Page, reduced: boolean, hasTouch = false): Promise<void> {
  const s = await snap(page);
  expect(s.coverage).toBeGreaterThanOrEqual(0.995);
  expect(s.reducedMotion).toBe(reduced);
  const motion = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.motion());
  expect(motion).toMatchObject(
    reduced
      ? { reduced: true, fadeMs: 120, pressEase: 'Linear', pressDownMs: 120 }
      : { reduced: false, fadeMs: 0, pressEase: 'Back.easeOut', pressDownMs: 70 },
  );
  expect(s.targets.length).toBeGreaterThan(0);
  expect(s.targets.length).toBeLessThanOrEqual(12);
  for (const t of s.targets) {
    expect(t.words, `${t.id} words`).toBeLessThanOrEqual(3);
    expect(t.cssRect.w, `${t.id} w`).toBeGreaterThan(0);
    expect(t.cssRect.h, `${t.id} h`).toBeGreaterThan(0);
    expect(t.cssRect.x, `${t.id} safe left`).toBeGreaterThanOrEqual(s.safe.left - 0.001);
    expect(t.cssRect.y, `${t.id} safe top`).toBeGreaterThanOrEqual(s.safe.top - 0.001);
    expect(t.cssRect.x + t.cssRect.w).toBeLessThanOrEqual(s.cssW - s.safe.right + 0.001);
    expect(t.cssRect.y + t.cssRect.h).toBeLessThanOrEqual(s.cssH - s.safe.bottom + 0.001);
    if (hasTouch) {
      expect(t.uiW, `${t.id} uiW`).toBeGreaterThanOrEqual(t.zone === 'counter' ? 32 : 30);
      expect(t.uiH, `${t.id} uiH`).toBeGreaterThanOrEqual(t.zone === 'counter' ? 32 : 30);
    }
  }
  for (let i = 0; i < s.targets.length; i++)
    for (let j = i + 1; j < s.targets.length; j++) {
      const a = s.targets[i]!;
      const b = s.targets[j]!;
      expect(overlap(a.cssRect, b.cssRect), `${a.id}/${b.id} overlap`).toBe(false);
      expect(gap(a.cssRect, b.cssRect), `${a.id}/${b.id} gap`).toBeGreaterThanOrEqual(8);
    }
  for (const c of s.copy) expect(c.words, `${c.id} words`).toBeLessThanOrEqual(12);
  for (const t of s.texts) {
    expect(t.text).not.toMatch(/\b(SPACE|ESC|ENTER|CLICK|SHIFT|CTRL|KEYS?)\b/i);
    expect(t.capHeightCss, `${t.id} U4`).toBeGreaterThanOrEqual(10.65);
  }
}

test.describe('v2 Kit A gallery (G1.5)', () => {
  for (const label of ['phone-portrait', 'desktop-1920'] as const)
    test(`${label} passes every UX lint in default and reduced-motion modes`, async ({
      browser,
    }, testInfo) => {
      for (const reduced of [false, true])
        await withPage(
          browser,
          testInfo,
          label,
          async (page) => {
            await expectLints(page, reduced);
            if (!reduced)
              await page.screenshot({ path: path.join('test-results', 'v2-kit', `${label}.png`) });
          },
          reduced,
        );
    });
  test('an edge press squashes only the visual and fires onClick on release', async ({
    browser,
  }, testInfo) => {
    await withPage(browser, testInfo, 'phone-portrait', async (page) => {
      const target = await rect(page, 'kit.a.primary');
      const before = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize());
      const n = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.clicks());
      await page.mouse.move(target.x + target.w - 1, target.y + target.h / 2);
      await page.mouse.down();
      await page.waitForFunction(
        (w: number) =>
          (window as unknown as Hooks).__nyanKit!.visualSize().displayW < w &&
          (window as unknown as Hooks).__nyanKit!.hitSize().displayW === w,
        before.w,
      );
      expect(await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize())).toEqual(
        before,
      );
      await page.mouse.up();
      await page.waitForFunction(
        (v: number) => (window as unknown as Hooks).__nyanKit!.clicks() === v + 1,
        n,
      );
      expect(await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.hitSize())).toEqual(
        before,
      );
    });
  });
  test('updating a hidden pill keeps it hidden and refreshes its word count', async ({
    browser,
  }, testInfo) => {
    await withPage(browser, testInfo, 'desktop-1920', async (page) => {
      await page.evaluate(() => {
        const p = (window as unknown as Hooks).__nyanKit!.pill();
        p.setVisible(false);
        p.setLabel('one two three four');
        p.setVisible(true);
      });
      const s = await snap(page);
      expect(s.targets.find((t) => t.id === 'kit.a.pill')?.words).toBe(4);
      expect(s.texts.find((t) => t.id === 'kit.a.pill.label')?.text).toBe('one two three four');
    });
  });
  test('drag-off cancels the press and a release from elsewhere is not a click', async ({
    browser,
  }, testInfo) => {
    await withPage(browser, testInfo, 'phone-portrait', async (page) => {
      const r = await rect(page, 'kit.a.primary');
      const w = (await kit<{ w: number }>(page, 'hitSize')).w;
      const clicks = () => page.evaluate(() => (window as unknown as Hooks).__nyanKit!.clicks());
      const start = await clicks();
      await page.mouse.move(r.x + r.w / 2, r.y - 20);
      await page.mouse.down();
      await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2);
      await page.mouse.up();
      expect(await clicks()).toBe(start);
      await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2);
      await page.mouse.down();
      await page.waitForFunction(
        (v: number) => (window as unknown as Hooks).__nyanKit!.visualSize().displayW < v,
        w,
      );
      await page.mouse.move(r.x + r.w / 2, r.y + r.h + 12);
      await page.mouse.up();
      await page.waitForFunction(
        (v: number) => (window as unknown as Hooks).__nyanKit!.visualSize().displayW === v,
        w,
      );
      expect(await clicks()).toBe(start);
    });
  });
  test('rotation re-lays out the gallery inside the new viewport', async ({
    browser,
  }, testInfo) => {
    await withPage(browser, testInfo, 'phone-portrait', async (page) => {
      expect(await kit<{ mode: string }>(page, 'layout')).toMatchObject({ mode: 'stacked' });
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(
        () =>
          ((window as unknown as Hooks).__nyanKit!.layout() as { mode: string }).mode === 'side',
      );
      const s = await snap(page);
      for (const t of s.targets)
        expect(t.cssRect.y + t.cssRect.h, `${t.id} bottom`).toBeLessThanOrEqual(
          s.cssH - s.safe.bottom + 0.001,
        );
    });
  });

  test('an unrelated mouse-button release is not a click', async ({ browser }, testInfo) => {
    await withPage(browser, testInfo, 'desktop-1920', async (page) => {
      const r = center(await rect(page, 'kit.a.primary'));
      const clicks = () => page.evaluate(() => (window as unknown as Hooks).__nyanKit!.clicks());
      const n = await clicks();
      const cdp = await page.context().newCDPSession(page);
      const send = (
        type: 'mouseMoved' | 'mousePressed' | 'mouseReleased',
        button?: 'left' | 'middle',
        buttons?: number,
      ) =>
        cdp.send('Input.dispatchMouseEvent', {
          type,
          x: Math.round(r.x),
          y: Math.round(r.y),
          ...(button ? { button, buttons: buttons ?? 0, clickCount: 1 } : {}),
        });
      await send('mouseMoved');
      await send('mousePressed', 'left', 1);
      await send('mousePressed', 'middle', 5);
      await send('mouseReleased', 'middle', 1);
      await page.waitForTimeout(150);
      expect(await clicks()).toBe(n);
      await send('mouseReleased', 'left', 0);
      await page.waitForFunction(
        (v: number) => (window as unknown as Hooks).__nyanKit!.clicks() === v + 1,
        n,
      );
    });
  });
});

/** G1.6 tabs, overlays and gestures. */

const clickId = async (page: Page, id: string): Promise<void> => {
  const p = center(await rect(page, id));
  await page.mouse.click(p.x, p.y);
};
const waitKit = (page: Page, key: string, value: unknown): Promise<unknown> =>
  page.waitForFunction(
    (s: { key: string; value: unknown }) => {
      const k = (window as unknown as Hooks).__nyanKit!;
      const m: Record<string, unknown> = {
        tab: k.tab!(),
        sheetOpen: k.sheetOpen!(),
        modalOpen: k.modalOpen!(),
      };
      return m[s.key] === s.value;
    },
    { key, value },
  );

/* Pin performance.now to a fixed offset: 0 before down, 120 before up, null after. */
// prettier-ignore
const setClock = (page: Page, offsetMs: number | null): Promise<void> => page.evaluate((step) => {
  const g = globalThis as typeof globalThis & { __origNow?: () => number; __clockAt?: number };
  g.__origNow ??= performance.now.bind(performance);
  g.__clockAt ??= g.__origNow();
  performance.now = step === null ? g.__origNow! : () => g.__clockAt! + step;
}, offsetMs);

test.describe('v2 Kit B (G1.6)', () => {
  const overlay = async (page: Page, open: string, id: string): Promise<void> => {
    await clickId(page, open);
    await waitKit(page, open === 'kit.b.openSheet' ? 'sheetOpen' : 'modalOpen', true);
    expect((await snap(page)).targets.map((t) => t.id)).toEqual([id]);
    await expectLints(page, false);
    await clickId(page, id);
    await waitKit(page, open === 'kit.b.openSheet' ? 'sheetOpen' : 'modalOpen', false);
  };

  for (const ref of REFERENCE_VIEWPORTS)
    test(`${ref.label} passes UX lints on both tabs and in both overlays`, async ({
      browser,
    }, testInfo) => {
      await withPage(browser, testInfo, ref.label, async (page) => {
        await expectLints(page, false, ref.hasTouch);
        await clickId(page, 'kit.b.tab.1');
        await waitKit(page, 'tab', 'Kit B');
        await expectLints(page, false, ref.hasTouch);
        await overlay(page, 'kit.b.openSheet', 'sheet.close');
        await overlay(page, 'kit.b.openModal', 'modal.done');
      });
    });

  test.describe.configure({ mode: 'serial' });
  for (const label of ['phone-portrait', 'desktop-1920'] as const)
    test(`${label} completes tap, hold, drag and swipe gestures`, async ({ browser }, testInfo) => {
      await withPage(browser, testInfo, label, async (page) => {
        // Await each CDP send so pointerdown -> pointermove -> pointerup are
        // strictly ordered before the game classifies the release.
        const cdp = await page.context().newCDPSession(page);
        const touch = label === 'phone-portrait';
        const pt = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });
        let last = { x: 0, y: 0 };
        const send = (kind: 'down' | 'move' | 'up', p?: { x: number; y: number }) => {
          if (p) last = pt(p);
          const suffix = kind === 'down' ? 'Start' : kind === 'move' ? 'Move' : 'End';
          return touch
            ? cdp.send('Input.dispatchTouchEvent', {
                type: `touch${suffix}`,
                touchPoints: kind === 'up' ? [] : [last],
              })
            : cdp.send('Input.dispatchMouseEvent', {
                type: `mouse${kind === 'down' ? 'Pressed' : kind === 'move' ? 'Moved' : 'Released'}`,
                ...last,
                button: kind === 'move' ? 'none' : 'left',
                buttons: kind === 'up' ? 0 : 1,
                clickCount: 1,
              });
        };
        const down = (p: { x: number; y: number }) => send('down', p);
        const move = (p: { x: number; y: number }) => send('move', p);
        const up = () => send('up');
        const tap = (p: { x: number; y: number }) =>
          touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y);
        await tap(center(await rect(page, 'kit.b.tab.1')));
        await waitKit(page, 'tab', 'Kit B');
        await down(center(await rect(page, 'kit.b.tray.0')));
        await page.waitForFunction(
          () => (window as unknown as Hooks).__nyanKit!.holdCount!() === 1,
          undefined,
          { timeout: 5_000 },
        );
        await up();
        const drag = center(await rect(page, 'kit.b.tray.1'));
        await down(drag);
        for (let i = 1; i <= 4; i++) await move({ x: drag.x + i * 5, y: drag.y });
        await page.waitForFunction(() => (window as unknown as Hooks).__nyanKit!.dragCount!() >= 1);
        await up();
        await tap(center(await rect(page, 'kit.b.openSheet')));
        await waitKit(page, 'sheetOpen', true);
        const closeRect = await rect(page, 'sheet.close');
        const swipe = { x: (await snap(page)).cssW / 2, y: closeRect.y + closeRect.h + 16 };
        // The clock pins down at t0 and release at t0+120: 60px in 120ms is
        // 0.5px/ms regardless of host speed. Wait for the sheet to close.
        await setClock(page, 0);
        const swipes = await kit<number>(page, 'swipeCount');
        await down(swipe);
        await setClock(page, 120);
        await move({ x: swipe.x, y: swipe.y + 60 });
        await up();
        await setClock(page, null);
        await page.waitForFunction(
          (n: number) => (window as unknown as Hooks).__nyanKit!.swipeCount!() > n,
          swipes,
          { timeout: 5_000 },
        );
        await page.waitForFunction(
          () =>
            (window as unknown as Hooks).__nyanKit!.swipeCount!() >= 1 &&
            (window as unknown as Hooks).__nyanKit!.sheetOpen!() === false,
        );
        expect(await kit<'Kit A' | 'Kit B'>(page, 'tab')).toBe('Kit B');
        expect(await kit<number>(page, 'holdCount')).toBe(1);
      });
    });
});
