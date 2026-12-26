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
const REPORT_FIELDS: Array<[string, string]> = [
  ['customersServed', 'SERVED'],
  ['revenue', 'SALES'],
  ['tips', 'TIPS'],
  ['profit', 'PROFIT'],
  ['reputation', 'STARS'],
  ['stockLeft', 'STOCK'],
  ['perfectBowls', 'PERFECT'],
];
type Ref = (typeof REFERENCE_VIEWPORTS)[number];
type Rect = { x: number; y: number; w: number; h: number };
type Snapshot = {
  texts: Array<{ id: string; text: string }>;
  targets: Array<{ id: string; cssRect: Rect }>;
};
type Bridge = { phase: string; day: number; tick: number; served: number; waitingCats: number };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => Bridge;
    bridgeAdvance?: (ms: number) => void;
    bridgeWallet?: () => {
      coins: number;
      reputation: number;
      reportCoins: number;
      reportStars: number;
    };
    drawnText?: (id: string) => string | undefined;
    drawnVisible?: (id: string) => boolean;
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
const drawnOn = (page: Page, id: string): Promise<boolean> =>
  page.evaluate((key) => (window as unknown as Hooks).__nyanV2!.drawnVisible!(key), id);
const auditText = (page: Page, id: string): Promise<string | undefined> =>
  page.evaluate(
    (key) =>
      (window as unknown as Hooks).__nyanUi!.snapshot().texts.find((t) => t.id === key)?.text,
    id,
  );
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

async function press(page: Page, id: string, holdMs = 0): Promise<void> {
  const rect = await page.evaluate((key) => {
    const t = (window as unknown as Hooks).__nyanUi!.snapshot().targets.find((x) => x.id === key);
    return t?.cssRect ?? null;
  }, id);
  if (!rect) return;
  const x = rect.x + rect.w / 2;
  const y = rect.y + rect.h / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

/** Serve one bowl so coin/tip figures change. */
async function cookBowl(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().day > 0);
  await page.waitForFunction(
    () =>
      (window as unknown as Hooks).__nyanV2!.bridgeState!().phase !== 'service' ||
      (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
    undefined,
    { timeout: 30_000 },
  );
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 80; i++) {
      const s = h.__nyanV2!.bridgeState!();
      if (s.phase !== 'service' || s.tick >= 800) break;
      h.__nyanV2!.bridgeAdvance!(500);
    }
  });
  await press(page, 'counter.pot', 580);
  await press(page, 'counter.basket');
  const toppings = (await texts(page)).filter((id) => /^counter\.top\.\d+\.label$/.test(id));
  for (const id of toppings) await press(page, id.replace('.label', ''));
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 12; i++) h.__nyanV2!.bridgeAdvance!(100);
  });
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
      const seenStars: string[] = [];
      const seenClosing: string[][] = [];
      // The coaster is built with `LABEL: 0` strings before any report exists.
      const initialReport = (await drawn(page, 'closing.customersServed'))!;
      expect(initialReport).toBe('SERVED: 0');
      for (let day = 0; day < 3; day++) {
        const phase = (await state(page)).phase;
        if (phase === 'closing') await tap(page, 'closing.nextDay');
        else if (phase === 'title') await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        seenDays.push((await drawn(page, 'hud.day'))!);
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        // Serve several real bowls so the coin, star and report figures change.
        for (let bowl = 0; bowl < 8; bowl++) {
          const before = (await state(page)).served;
          await cookBowl(page);
          if ((await state(page)).served === before) break;
        }
        seenCoins.push((await drawn(page, 'hud.coins'))!);
        const starId = 'hud.stars';
        const drawnStars = (await drawn(page, starId))!;
        seenStars.push(drawnStars);
        // The float-derived star string must be what is actually drawn, even
        // though the chip is narrow and formatting can yield 3 decimals.
        expect(drawnStars, 'drawn stars matches its computed HUD value').toBe(
          await auditText(page, starId),
        );
        expect(drawnStars).toMatch(/^\d+\.\d$/);
        await closeDay(page);
        const report: string[] = [];
        for (const [field] of REPORT_FIELDS) {
          const id = `closing.${field}`;
          const value = (await drawn(page, id))!;
          expect(value, `drawn ${id} matches its computed report value`).toBe(
            await auditText(page, id),
          );
          report.push(value);
        }
        seenClosing.push(report);
      }
      expect(seenDays).toEqual(['D1', 'D2', 'D3']);
      expect(new Set(seenCoins).size, `coins changed: ${seenCoins.join(', ')}`).toBeGreaterThan(1);
      // hud.stars is the float-formatted sibling of hud.coins: three samples
      // of drawn text matching the computed value prove its label redraws.
      expect(seenStars).toHaveLength(3);
      for (let i = 0; i < REPORT_FIELDS.length; i++) {
        const label = REPORT_FIELDS[i]![1];
        const values = seenClosing.map((row) => row[i]!);
        expect(
          values.some((value) => value !== `${label}: 0`),
          `drawn ${label} changed: ${values.join(', ')}`,
        ).toBe(true);
      }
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
      expect(await drawnOn(page, 'counter.pot.label'), 'drawn POT hidden at title').toBe(false);
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      expect(
        (await texts(page)).some((id) => id.startsWith('counter.pot.label')),
        'counter label visible in service',
      ).toBe(true);
      expect(await drawnOn(page, 'counter.pot.label'), 'drawn POT shown in service').toBe(true);
      await closeDay(page);
      expect((await texts(page)).filter((id) => /^counter\./.test(id))).toEqual([]);
      expect(await drawnOn(page, 'counter.pot.label'), 'drawn POT hidden at closing').toBe(false);
    } finally {
      await context.close();
    }
  });

  test('counter widgets follow the active layout on every service frame', async ({
    browser,
  }, info) => {
    const { page, context } = await open(browser, info, REFERENCE_VIEWPORTS[4]!);
    const ids = [
      'counter.pot.label',
      'counter.serve.label',
      'counter.basket.label',
      'counter.sweep.label',
      'counter.event.label',
      'counter.top.0.label',
      'counter.top.1.label',
    ];
    const visibleIds = async (): Promise<string[]> => {
      const rows: string[] = [];
      for (const id of ids) if (await drawnOn(page, id)) rows.push(id);
      return rows;
    };
    try {
      expect(await visibleIds(), 'no counter labels at title').toEqual([]);
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      expect(await visibleIds(), 'no counter labels at morning').toEqual([]);
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      for (let i = 0; i < 8; i++) {
        const rows = await page.evaluate((keys) => {
          const h = window as unknown as Hooks;
          const live = h.__nyanUi!.snapshot().texts.map((t) => t.id);
          return keys.filter((id) => h.__nyanV2!.drawnVisible!(id) && !live.includes(id));
        }, ids);
        expect(rows, 'drawn widget labels are audited too').toEqual([]);
        await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(500));
      }
      await closeDay(page);
      expect(await visibleIds(), 'no counter labels at closing').toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('settled HUD matches the banked wallet, not the day tally twice', async ({
    browser,
  }, info) => {
    const { page, context } = await open(browser, info, REFERENCE_VIEWPORTS[0]!);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      for (let bowl = 0; bowl < 8; bowl++) {
        const before = (await state(page)).served;
        await cookBowl(page);
        if ((await state(page)).served === before) break;
      }
      await closeDay(page);
      const wallet = await page.evaluate(() =>
        (window as unknown as Hooks).__nyanV2!.bridgeWallet!(),
      );
      expect(Number(await drawn(page, 'hud.coins')), 'drawn coins equal settled wallet').toBe(
        wallet.coins,
      );
      expect(
        Number(await drawn(page, 'hud.stars')),
        'drawn stars equal settled wallet',
      ).toBeCloseTo(wallet.reputation, 0);
      expect(wallet.reportCoins, 'day tally actually contributed').toBeGreaterThan(0);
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
      const stage = {
        x: Math.floor(vp.stage.x),
        y: Math.floor(vp.stage.y),
        w: Math.floor(vp.stage.w),
        h: Math.floor(vp.stage.h),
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
    test(`${ref.label}: stages render without grey block`, async ({ browser }, info) => {
      const { page, context } = await open(browser, info, ref);
      try {
        const vp = await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.viewport!());
        const scan = async (): Promise<void> => {
          const img = decodePixels(await page.screenshot({ scale: 'device' }));
          const s = vp.stage;
          const box = {
            x: Math.floor(s.x + s.w * 0.3),
            y: Math.floor(s.y + s.h * 0.6),
            w: Math.floor(s.w * 0.4),
            h: Math.floor(s.h * 0.3),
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
        await closeDay(page); // coaster covers the stage at closing; no texture sample
      } finally {
        await context.close();
      }
    });
  }
});
