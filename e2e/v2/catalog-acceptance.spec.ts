/** NN-G4.4 catalogue acceptance: seats, persistence, tier-up, closing, screenshots. */
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { createSimState } from '@nyan-noodle/sim';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE = process.env.E2E_BASE_PATH ?? '/';
type Ref = (typeof REFERENCE_VIEWPORTS)[number];
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; group: string; zone: string; uiW: number; uiH: number; cssRect: Rect };
type Snapshot = { targets: Target[]; texts: Array<{ id: string; text: string }> };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => {
      phase: string;
      tick: number;
      served: number;
      waitingCats: number;
      waitingSeats: readonly number[];
    };
    bridgeAdvance?: (deltaMs: number) => void;
    bridgeWallet?: () => { coins: number };
    bridgeCommands?: () => Array<{ cmd: { t: string } }>;
    drawnText?: (id: string) => string | undefined;
  };
  __nyanUi?: { snapshot: () => Snapshot };
  __nyanScene?: { openCatalog?: () => void };
};
const snap = (p: Page): Promise<Snapshot> =>
  p.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot!());
const openCatalog = (p: Page): Promise<void> =>
  p.evaluate(() => (window as unknown as Hooks).__nyanScene!.openCatalog!());
const coins = (p: Page): Promise<number> =>
  p.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeWallet!().coins);
const drawn = (p: Page, id: string): Promise<string | undefined> =>
  p.evaluate((key) => (window as unknown as Hooks).__nyanV2!.drawnText!(key), id);
const RICH_SAVE = (() => {
  const state = createSimState(42, 'cart');
  return {
    format: 'nyan-noodle-save-v2',
    v2Version: 1,
    savedAt: '2024-01-01T00:00:00.000Z',
    ftueDone: true,
    pace: '1.5x',
    manualServe: true,
    state: { ...state, economy: { ...state.economy, fishCoins: 5000 } },
  };
})();

async function open(
  browser: Browser,
  info: TestInfo,
  ref: Ref,
  save: unknown = RICH_SAVE,
  seedOnce = false,
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  await context.addInitScript((args: { save: unknown; seedOnce: boolean }) => {
    if (location.protocol.startsWith('http')) {
      if (args.seedOnce) {
        if (sessionStorage.getItem('catalog-seeded')) return;
        sessionStorage.setItem('catalog-seeded', '1');
      }
      localStorage.setItem('nyan-noodle/save-v2', JSON.stringify(args.save));
    }
  }, { save, seedOnce });
  const page = await context.newPage();
  page.on('dialog', (d) => void d.dismiss());
  await page.goto(`${BASE}?v2=1&seed=42`);
  await page.waitForFunction(
    () =>
      (window as unknown as Hooks).__nyanV2?.sceneStarts === 1 &&
      typeof (window as unknown as Hooks).__nyanScene?.openCatalog === 'function',
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}
const tap = async (p: Page, id: string): Promise<void> => {
  const t = (await snap(p)).targets.find((v) => v.id === id);
  if (!t) return;
  await p.mouse.click(t.cssRect.x + t.cssRect.w / 2, t.cssRect.y + t.cssRect.h / 2);
};
test.describe('v2 catalogue acceptance (NN-G4.4)', () => {
  // Seed helpers -----------------------------------------------------------
  const withEconomy = (state: ReturnType<typeof createSimState>, coins: number, stars: number) => ({
    format: 'nyan-noodle-save-v2',
    v2Version: 1,
    savedAt: '2024-01-01T00:00:00.000Z',
    ftueDone: true,
    pace: '1.5x',
    manualServe: true,
    state: { ...state, economy: { ...state.economy, fishCoins: coins, reputation: stars } },
  });
  const STARRED_SAVE = withEconomy(createSimState(42, 'cart'), 5000, 1);
  // Stall (4 seats) with the two furthest stools removed and exactly one stool
  // (20c) in the wallet: Add Seats must buy one of the two missing seats and
  // then report the next one as unaffordable.
  const SEAT_SAVE = (() => {
    const state = createSimState(42, 'stall');
    const stools = state.items
      .filter((i) => i.kind === 'stool')
      .sort((a, b) => a.x - b.x);
    const drop = new Set(stools.slice(-2).map((i) => i.id));
    return withEconomy({ ...state, items: state.items.filter((i) => !drop.has(i.id)) }, 20, 0);
  })();

  const waitPhase = async (p: Page, expected: string): Promise<void> => {
    await p.waitForFunction(
      (want) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === want,
      expected,
      { timeout: 20_000 },
    );
  };
  /** Drive the sim deterministically until `expected` phase (no wall clock). */
  const sweepToPhase = async (p: Page, expected: string): Promise<void> => {
    await p.evaluate((want) => {
      const h = window as unknown as Hooks;
      for (let i = 0; i < 3000 && h.__nyanV2!.bridgeState!().phase !== want; i++)
        h.__nyanV2!.bridgeAdvance!(500);
    }, expected);
    await waitPhase(p, expected);
  };
  /** Sweep until a cat is waiting at `seatIndex`; returns whether it happened. */
  const sweepToSeat = async (p: Page, seatIndex: number): Promise<boolean> =>
    p.evaluate((want) => {
      const h = window as unknown as Hooks;
      for (let i = 0; i < 1600; i++) {
        const s = h.__nyanV2!.bridgeState!();
        if (s.phase !== 'service') break;
        if (s.waitingSeats.includes(want)) return true;
        h.__nyanV2!.bridgeAdvance!(250);
      }
      return h.__nyanV2!.bridgeState!().waitingSeats.includes(want);
    }, seatIndex);

  test(
    'phone-portrait: Add Seats buys what fits, then disables, and a cat sits in the new seat',
    async ({
    browser,
  }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref, SEAT_SAVE);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      await tap(page, 'catalog.tab.3');
      await expect.poll(() => drawn(page, 'catalog.card.1.title')).toBe('Add Seats');
      expect(await drawn(page, 'catalog.card.1.cta.label')).toBe('Add Seat 20c');
      const tierCard = await drawn(page, 'catalog.card.0.title');
      const before = await coins(page);
      await tap(page, 'catalog.card.1.cta');
      await expect.poll(() => drawn(page, 'catalog.status')).toBe('Added +1 seats');
      expect(await coins(page)).toBe(before - 20);
      // One seat still missing but the wallet is empty: the same card stays,
      // now unaffordable and its CTA must not charge again.
      await expect.poll(() => drawn(page, 'catalog.card.1.cta.label')).toBe('Add Seat 20c');
      await tap(page, 'catalog.card.1.cta');
      expect(await coins(page)).toBe(0);
      expect(await drawn(page, 'catalog.card.0.title')).toBe(tierCard);
      await tap(page, 'sheet.close');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      // The bought stool is the third active seat (index 2); a waiting cat
      // must be able to sit in it and be focusable by a real tap.
      expect(await sweepToSeat(page, 2), 'a cat waits at the newly purchased seat').toBe(true);
      const beforeCmds = await page.evaluate(() =>
        (window as unknown as Hooks).__nyanV2!.bridgeCommands!().length,
      );
      await tap(page, 'world.cat.2');
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(200));
      const cmds = await page.evaluate(
        (from) => (window as unknown as Hooks).__nyanV2!.bridgeCommands!().slice(from),
        beforeCmds,
      );
      expect(cmds.some((c) => c.cmd.t === 'focus')).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('phone-portrait: Add Seats at capacity reads Seats Full and never charges', async ({
    browser,
  }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      await tap(page, 'catalog.tab.3');
      await expect.poll(() => drawn(page, 'catalog.card.1.title')).toBe('Add Seats');
      expect(await drawn(page, 'catalog.card.1.cta.label')).toBe('Seats Full');
      const before = await coins(page);
      await tap(page, 'catalog.card.1.cta');
      await page.waitForTimeout(120);
      expect(await coins(page)).toBe(before);
    } finally {
      await context.close();
    }
  });

  test(

    'phone-portrait: mastery and staff survive a reload',

    async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref, STARRED_SAVE, true);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      await tap(page, 'catalog.card.0.cta');
      await expect.poll(() => drawn(page, 'catalog.card.0.body')).toBe('L1 ●○○○○');
      await tap(page, 'catalog.tab.2');
      const hireTitle = await drawn(page, 'catalog.card.0.title');
      expect(hireTitle).toBeTruthy();
      await tap(page, 'catalog.card.0.cta');
      await expect
        .poll(() => drawn(page, 'catalog.status'))
        .toBe('New cat hired');
      await page.reload();
      await page.waitForFunction(
        () =>
          (window as unknown as Hooks).__nyanV2?.sceneStarts === 1 &&
          typeof (window as unknown as Hooks).__nyanScene?.openCatalog === 'function',
        undefined,
        { timeout: 40_000 },
      );
      await openCatalog(page);
      await expect.poll(() => drawn(page, 'catalog.card.0.body')).toBe('L1 ●○○○○');
      await tap(page, 'catalog.tab.2');
      await expect.poll(() => drawn(page, 'catalog.card.0.body')).toContain('●○○○○');
      expect(await drawn(page, 'catalog.card.0.body')).not.toBe('Hire a cat');
    } finally {
      await context.close();
    }
  });

  test(

    'phone-portrait: tier-up celebrates and the next tier follows',

    async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref, STARRED_SAVE);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      await tap(page, 'catalog.tab.3');
      await expect.poll(() => drawn(page, 'catalog.card.0.title')).toBe('Stall');
      const before = await coins(page);
      await tap(page, 'catalog.card.0.cta');
      await expect.poll(() => coins(page)).toBe(before - 80);
      await expect
        .poll(() => drawn(page, 'tier.celebration.body'))
        .toBe('Welcome to Stall!');
      await page.screenshot({
        path: path.resolve('test-results', 'phone-portrait--v2-tier-up.png'),
      });
      await expect.poll(() => drawn(page, 'catalog.card.0.title')).toBe('Small Shop');
    } finally {
      await context.close();
    }
  });

  test(

    'phone-portrait: closing report opens the catalogue',

    async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      await sweepToPhase(page, 'closing');
      await page.screenshot({
        path: path.resolve('test-results', 'phone-portrait--v2-closing.png'),
      });
      await tap(page, 'closing.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      expect(await drawn(page, 'catalog.title')).toBe('Catalogue');
    } finally {
      await context.close();
    }
  });

  test(

    'desktop-1920: mouse opens, switches tabs and closes the sheet',

    async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'desktop-1920')!;
    const { page, context } = await open(browser, info, ref);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      const recipes = await drawn(page, 'catalog.card.0.title');
      await tap(page, 'catalog.tab.1');
      await expect.poll(() => drawn(page, 'catalog.card.0.title')).not.toBe(recipes);
      await tap(page, 'sheet.close');
      expect((await snap(page)).targets.some((t) => t.id === 'sheet.close')).toBe(false);
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
    } finally {
      await context.close();
    }
  });

  // Visual proof for Ian: morning, every tab, closing and tier-up at every
  // reference size. Pull with --pull test-results and inspect one by one.
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label}: catalogue screenshots`, async ({ browser }, info) => {
      test.setTimeout(120_000);
      const { page, context } = await open(browser, info, ref, STARRED_SAVE);
      const shots = path.resolve('test-results/catalogue-shots');
      try {
        await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        await page.screenshot({ path: path.join(shots, `${ref.label}--morning.png`) });
        await tap(page, 'morning.catalog');
        await expect
          .poll(async () => (await snap(page)).targets.map((t) => t.id))
          .toContain('sheet.close');
        const tabNames = ['recipes', 'kitchen', 'staff', 'expand'];
        for (let i = 0; i < 4; i++) {
          if (i > 0) await tap(page, `catalog.tab.${i}`);
          await page.waitForTimeout(120);
          await page.screenshot({ path: path.join(shots, `${ref.label}--${tabNames[i]}.png`) });
        }
        // Tier-up from the Expand tab (starred save can afford the Stall).
        await tap(page, 'catalog.card.0.cta');
        await expect
          .poll(() => drawn(page, 'tier.celebration.body'))
          .toBe('Welcome to Stall!');
        await page.screenshot({ path: path.join(shots, `${ref.label}--tier-up.png`) });
        await tap(page, 'sheet.close');
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        await sweepToPhase(page, 'closing');
        await page.screenshot({ path: path.join(shots, `${ref.label}--closing.png`) });
      } finally {
        await context.close();
      }
    });
  }
});
