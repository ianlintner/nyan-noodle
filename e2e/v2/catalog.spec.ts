/** NN-G4.4 catalogue e2e: all viewports, tabs, modal hygiene and live purchases. */
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '../browserTest';
import { createSimState, masteryCost } from '@nyan-noodle/sim';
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
const phase = (p: Page): Promise<string> =>
  p.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase);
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
  await context.addInitScript(
    (args: { save: unknown; seedOnce: boolean }) => {
      if (location.protocol.startsWith('http')) {
        if (args.seedOnce) {
          if (sessionStorage.getItem('catalog-seeded')) return;
          sessionStorage.setItem('catalog-seeded', '1');
        }
        localStorage.setItem('nyan-noodle/save-v2', JSON.stringify(args.save));
      }
    },
    { save, seedOnce },
  );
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
const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const tap = async (p: Page, id: string): Promise<void> => {
  const t = (await snap(p)).targets.find((v) => v.id === id);
  if (!t) return;
  await p.mouse.click(t.cssRect.x + t.cssRect.w / 2, t.cssRect.y + t.cssRect.h / 2);
};

test.describe('v2 catalogue (NN-G4.4)', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label}: tabs, safe targets, HUD non-overlap and settings exclusion`, async ({
      browser,
    }, info) => {
      const { page, context } = await open(browser, info, ref);
      try {
        expect(await phase(page)).toBe('title');
        await openCatalog(page);
        const s = await snap(page);
        const ids = s.targets.map((t) => t.id);
        for (let i = 0; i < 4; i++) expect(ids, ref.label).toContain(`catalog.tab.${i}`);
        expect(ids).toContain('sheet.close');
        expect(ids.filter((id) => id.startsWith('catalog.page.')).length).toBeLessThanOrEqual(2);
        expect(
          ids.filter((id) => id.startsWith('catalog.card.') && id.endsWith('.cta')).length,
        ).toBeLessThanOrEqual(3);
        expect(ids.length).toBeLessThanOrEqual(12);
        const hud = s.targets.filter((t) =>
          ['status', 'coins', 'stars', 'dayClock', 'heat'].includes(t.id),
        );
        const catalog = s.targets.filter(
          (t) => t.id.startsWith('catalog.') || t.id === 'sheet.close',
        );
        for (const c of catalog)
          for (const h of hud) expect(overlap(c.cssRect, h.cssRect), `${c.id}/${h.id}`).toBe(false);
        // Opening settings must close the catalogue; both may never be visible together.
        await tap(page, 'hud.gear');
        const after = await snap(page);
        const visible = after.targets.filter(
          (t) => t.id.startsWith('catalog.') || t.id === 'sheet.close' || t.id === 'settings.close',
        );
        expect(visible.some((t) => t.id.startsWith('catalog.'))).toBe(false);
      } finally {
        await context.close();
      }
    });
  }

  test('phone-portrait: catalogue screenshot and tab switching', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref);
    try {
      await openCatalog(page);
      await page.screenshot({
        path: path.resolve('test-results', 'phone-portrait--v2-catalog.png'),
      });
      const recipeTitle = await drawn(page, 'catalog.card.0.title');
      expect(recipeTitle).toBeTruthy();
      await tap(page, 'catalog.tab.1');
      await expect.poll(() => drawn(page, 'catalog.card.0.title')).not.toBe(recipeTitle);
      await tap(page, 'catalog.tab.0');
      await expect.poll(() => drawn(page, 'catalog.card.0.title')).toBe(recipeTitle);
    } finally {
      await context.close();
    }
  });

  test('phone-portrait: morning entry, exact coin deduction and single charge', async ({
    browser,
  }, info) => {
    const ref = REFERENCE_VIEWPORTS.find((r) => r.label === 'phone-portrait')!;
    const { page, context } = await open(browser, info, ref);
    try {
      await tap(page, 'title.play');
      await expect.poll(() => phase(page)).toBe('morning');
      await tap(page, 'morning.catalog');
      await expect
        .poll(async () => (await snap(page)).targets.map((t) => t.id))
        .toContain('sheet.close');
      const before = await coins(page);
      const cost = masteryCost(0);
      await tap(page, 'catalog.card.0.cta');
      await expect.poll(() => coins(page)).toBe(before - cost);
      // A single physical tap must not be charged twice even after refreshes.
      await page.waitForTimeout(150);
      expect(await coins(page)).toBe(before - cost);
      await tap(page, 'sheet.close');
      expect((await snap(page)).targets.some((t) => t.id === 'sheet.close')).toBe(false);
      await tap(page, 'morning.card.0');
      await expect.poll(() => phase(page)).toBe('service');
      expect((await snap(page)).targets.some((t) => t.id === 'sheet.close')).toBe(false);
    } finally {
      await context.close();
    }
  });
});
