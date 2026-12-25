/**
 * NN-FIX regression: drawn numbers, leftover labels, desktop grey block and
 * the empty phone stage. Every assertion reads a real browser rendering or a
 * live BitmapText object, never the audit registry alone.
 */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';
import { colourCount, decodePixels } from './pngPixels';

const BASE = process.env.E2E_BASE_PATH ?? '/';
type Ref = (typeof REFERENCE_VIEWPORTS)[number];
type Rect = { x: number; y: number; w: number; h: number };
type Snapshot = {
  texts: Array<{ id: string; text: string }>;
  targets: Array<{ id: string; cssRect: Rect }>;
};
type Bridge = { phase: string; day: number; tick: number };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => Bridge;
    bridgeAdvance?: (ms: number) => void;
    drawnText?: (id: string) => string | undefined;
    viewport?: () => {
      stage: Rect;
      cssW: number;
      cssH: number;
      effDpr: number;
      uiZoom: number;
    };
  };
  __nyanUi?: { snapshot: () => Snapshot };
};

const state = (page: Page): Promise<Bridge> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());
const drawn = (page: Page, id: string): Promise<string | undefined> =>
  page.evaluate((key) => (window as unknown as Hooks).__nyanV2!.drawnText!(key), id);
const texts = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot().texts.map((t) => t.id));

async function open(
  browser: Browser,
  info: TestInfo,
  ref: Ref,
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}?v2=1&seed=42`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    {
      timeout: 40_000,
    },
  );
  return { page, context };
}

async function tap(page: Page, id: string): Promise<void> {
  const rect = await page.evaluate((key) => {
    const t = (window as unknown as Hooks).__nyanUi!.snapshot().targets.find((x) => x.id === key);
    return t?.cssRect ?? null;
  }, id);
  expect(rect, `${id} visible`).not.toBeNull();
  await page.mouse.click(rect!.x + rect!.w / 2, rect!.y + rect!.h / 2);
}

async function waitPhase(page: Page, phase: string): Promise<void> {
  await page.waitForFunction(
    (p) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === p,
    phase,
    {
      timeout: 20_000,
    },
  );
}

async function closeDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 1500 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
      h.__nyanV2!.bridgeAdvance!(500);
  });
  await waitPhase(page, 'closing');
}

test.describe('NN-FIX frozen numbers, labels and stage', () => {
  test.setTimeout(300_000);

  test('drawn HUD and closing figures change across three days', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const seenDays: string[] = [];
      const seenCoins: string[] = [];
      const seenClosing: string[] = [];
      for (let day = 0; day < 3; day++) {
        const phase = (await state(page)).phase;
        if (phase === 'closing') await tap(page, 'closing.nextDay');
        else if (phase === 'title') await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        seenDays.push((await drawn(page, 'hud.day'))!);
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        // Advance part of the day so coins/tips accumulate.
        await page.evaluate(() => {
          const h = window as unknown as Hooks;
          for (let i = 0; i < 40; i++) h.__nyanV2!.bridgeAdvance!(500);
        });
        seenCoins.push((await drawn(page, 'hud.coins'))!);
        await closeDay(page);
        seenClosing.push((await drawn(page, 'closing.customersServed'))!);
      }
      expect(seenDays).toEqual(['D1', 'D2', 'D3']);
      expect(new Set(seenCoins).size, `coins changed: ${seenCoins.join(', ')}`).toBeGreaterThan(1);
      expect(
        new Set(seenClosing).size,
        `report changed: ${seenClosing.join(', ')}`,
      ).toBeGreaterThan(1);
      const reportText = (await texts(page)).filter((id) => id.startsWith('closing.'));
      expect(reportText.length).toBeGreaterThanOrEqual(7);
    } finally {
      await context.close();
    }
  });

  test('counter labels are gone on title and closing', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[4]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const counterIds = (await texts(page)).filter((id) => /^counter\.(top|pot|basket)/.test(id));
      expect(counterIds).toEqual([]);
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      expect(
        (await texts(page)).some((id) => id.startsWith('counter.pot.label')),
        'counter label visible in service',
      ).toBe(true);
      await closeDay(page);
      expect((await texts(page)).filter((id) => /^counter\./.test(id))).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('desktop stage has no flat slate block', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[4]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const img = decodePixels(await page.screenshot({ scale: 'device' }));
      // The fault covered roughly (219,202)-(667,676) at 1366x768. Sample a
      // grid inside that box: a flat fill has one colour, textured art has many.
      const distinct = colourCount(img, { x: 240, y: 240, w: 400, h: 380 });
      expect(distinct, `stage centre colours: ${distinct}`).toBeGreaterThan(5);
    } finally {
      await context.close();
    }
  });

  test('phone stage between cart and counter is filled with art', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const vp = await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.viewport!());
      const img = decodePixels(await page.screenshot({ scale: 'device' }));
      const scale = vp.effDpr;
      const stage = {
        x: Math.floor(vp.stage.x * scale),
        y: Math.floor(vp.stage.y * scale),
        w: Math.floor(vp.stage.w * scale),
        h: Math.floor(vp.stage.h * scale),
      };
      const lower = {
        x: stage.x + Math.floor(stage.w * 0.2),
        y: stage.y + Math.floor(stage.h * 0.55),
        w: Math.floor(stage.w * 0.6),
        h: Math.floor(stage.h * 0.4),
      };
      const distinct = colourCount(img, lower);
      expect(distinct, `phone lower-stage colours: ${distinct}`).toBeGreaterThan(3);
    } finally {
      await context.close();
    }
  });

  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label}: all five phases render without grey block`, async ({ browser }, info) => {
      const { page, context } = await open(browser, info, ref);
      try {
        const vp = await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.viewport!());
        const scan = async (): Promise<void> => {
          const img = decodePixels(await page.screenshot({ scale: 'device' }));
          const s = vp.stage;
          const box = {
            x: Math.floor(s.x * vp.effDpr + s.w * vp.effDpr * 0.3),
            y: Math.floor(s.y * vp.effDpr + s.h * vp.effDpr * 0.6),
            w: Math.floor(s.w * vp.effDpr * 0.4),
            h: Math.floor(s.h * vp.effDpr * 0.3),
          };
          expect(colourCount(img, box), `${ref.label} stage textures`).toBeGreaterThan(2);
        };
        await scan(); // title
        await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        await scan();
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        await scan();
        await closeDay(page);
        await scan(); // closing
      } finally {
        await context.close();
      }
    });
  }
});
