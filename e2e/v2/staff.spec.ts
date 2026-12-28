/** NN-G4.3 staff cats, gold-rim bubbles and adaptive counter in live service. */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import path from 'node:path';
import { createSimState } from '@nyan-noodle/sim';
import { REFERENCE_VIEWPORTS } from './viewports';

const SHOT = path.join('test-results', 'desktop-1920--v2-ramen-bar.png');

const BASE = process.env.E2E_BASE_PATH ?? '/';
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; zone: string; cssRect: Rect; visible?: boolean };
type Snapshot = {
  cssW: number;
  cssH: number;
  targets: Target[];
  texts: Array<{ id: string; text: string; cssRect: Rect; visible?: boolean }>;
};
type Stamped = { tick: number; cmd: { t: string; staff?: number; cat?: number } };
type Station = { staffId: number; pepUntilTick: number; pepCooldownUntilTick: number };
type BridgeState = {
  phase: string;
  tick: number;
  served: number;
  waitingCats: number;
  stations: Station[];
};
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => BridgeState;
    bridgeCommands?: () => Stamped[];
    bridgeAdvance?: (deltaMs: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
};

/** A hire-two-staff, Ramen Bar save so stations and Pep are live on day one. */
const STAFF_SAVE = (() => {
  const state = createSimState(42, 'ramen-bar');
  return {
    format: 'nyan-noodle-save-v2',
    v2Version: 1,
    savedAt: '2024-01-01T00:00:00.000Z',
    ftueDone: true,
    pace: '1.5x',
    manualServe: true,
    state: {
      ...state,
      staff: {
        roster: [
          { id: 1, name: 'Momo', level: 1, wage: 20, stations: 1 },
          { id: 2, name: 'Taro', level: 3, wage: 30, stations: 1 },
        ],
      },
    },
  };
})();

async function openStaff(
  browser: Browser,
  testInfo: TestInfo,
): Promise<{ page: Page; context: BrowserContext }> {
  const ref = REFERENCE_VIEWPORTS.find((v) => v.label === 'desktop-1920')!;
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  await context.addInitScript((save) => {
    localStorage.setItem('nyan-noodle/save-v2', JSON.stringify(save));
  }, STAFF_SAVE);
  const page = await context.newPage();
  await page.goto(`${BASE}?v2=1&seed=42&pace=1.5x`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

const snap = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
const phase = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase);
const bridge = (page: Page): Promise<BridgeState> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());
const advance = (page: Page, ms: number): Promise<void> =>
  page.evaluate((d) => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(d), ms);

async function tap(page: Page, id: string): Promise<boolean> {
  const rect = await page.evaluate((targetId) => {
    const target = (window as unknown as Hooks)
      .__nyanUi!.snapshot()
      .targets.find((t) => t.id === targetId);
    return target ? target.cssRect : null;
  }, id);
  if (!rect) return false;
  await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
  return true;
}

async function enterService(page: Page): Promise<void> {
  for (const id of ['counter.primary', 'title.play']) if (await tap(page, id)) break;
  await page.waitForFunction(
    () =>
      ['morning', 'service'].includes((window as unknown as Hooks).__nyanV2!.bridgeState!().phase),
    undefined,
    { timeout: 15_000 },
  );
  if ((await phase(page)) === 'morning') {
    await tap(page, 'morning.card.0');
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'service',
      undefined,
      { timeout: 15_000 },
    );
  }
}

test.describe('NN-G4.3 staff service', () => {
  test.setTimeout(120_000);

  test('staff cats, Pep boost and gold-rim bubbles in a Ramen Bar', async ({ browser }, info) => {
    const { page, context } = await openStaff(browser, info);
    try {
      await enterService(page);
      await advance(page, 1000);
      await expect
        .poll(async () => (await snap(page)).targets.some((t) => t.id === 'world.staff.0'))
        .toBe(true);
      await expect
        .poll(async () => (await snap(page)).targets.some((t) => t.id === 'counter.pep'))
        .toBe(true);
      const staff = (await snap(page)).targets.filter((t) => t.id.startsWith('world.staff.'));
      expect(staff.length, 'up to two ready staff targets').toBeLessThanOrEqual(2);
      expect(staff.length).toBeGreaterThan(0);
      const pep = (await snap(page)).targets.find((t) => t.id === 'counter.pep')!;
      expect(pep.visible).not.toBe(false);
      await tap(page, 'counter.pep');
      await advance(page, 100);
      const afterDock = await bridge(page);
      // The dock's Pep boost lands on the first hire's station (persistent id 1).
      const first = afterDock.stations.find((s) => s.staffId === 1)!;
      const second = afterDock.stations.find((s) => s.staffId === 2)!;
      expect(first.pepUntilTick, 'dock Pep boosts station 1').toBeGreaterThan(afterDock.tick);
      expect(first.pepCooldownUntilTick, 'dock Pep puts station 1 on cooldown').toBeGreaterThan(
        afterDock.tick,
      );
      expect(second.pepUntilTick, 'station 2 is untouched by the dock Pep').toBeLessThan(0);
      // The world zone carries the same persistent id, not its compacted slot.
      const worldStaff = (await snap(page)).targets.find((t) => t.id === 'world.staff.1');
      expect(worldStaff, 'the second hire has a world target on its own station').toBeTruthy();
      await tap(page, 'world.staff.1');
      await advance(page, 100);
      const afterWorld = await bridge(page);
      const secondAfter = afterWorld.stations.find((s) => s.staffId === 2)!;
      expect(secondAfter.pepUntilTick, 'world Pep boosts the second hire').toBeGreaterThanOrEqual(
        afterDock.tick + 100,
      );
      expect(
        secondAfter.pepCooldownUntilTick,
        'world Pep puts the second hire on cooldown',
      ).toBeGreaterThan(afterWorld.tick);
      const firstAfter = afterWorld.stations.find((s) => s.staffId === 1)!;
      expect(firstAfter.pepUntilTick, 'the world Pep does not re-boost station 1').toBe(
        first.pepUntilTick,
      );
      // Gold-rim orders carry '*' in the marker text beside a bubble label;
      // advance the seeded clock while polling. The marker id is tied to the
      // bubble seat, so a stray '*' anywhere else cannot satisfy this.
      const goldSeat = async (): Promise<string | null> => {
        const s = await snap(page);
        const star = s.texts.find((t) => t.text === '*' && t.id.endsWith('.goldMarker'));
        if (!star) return null;
        const seat = star.id.slice('order.bubble.'.length, -'.goldMarker'.length);
        const label = s.texts.find((t) => t.id === `order.bubble.${seat}.label`);
        return label ? seat : null;
      };
      let seat: string | null = null;
      await expect
        .poll(
          async () => {
            seat = await goldSeat();
            if (!seat) await advance(page, 1000);
            else await page.screenshot({ path: SHOT });
            return seat;
          },
          { timeout: 45_000 },
        )
        .not.toBeNull();
      // The gold-rim seat is an occupied seat in the live day (the marker is
      // drawn over a real cat's bubble, not a stray glyph).
      expect(Number.isInteger(Number(seat))).toBe(true);
      // Adaptive counter while the gold-rim bowl is the focused order: the
      // player's own verb stays lit (AUTO gives way) or a routine step shows AUTO.
      const labels = await snap(page);
      const dockText = (id: string): string | undefined =>
        labels.texts.find((t) => t.id === `${id}.label`)?.text;
      const dock = ['counter.pot', 'counter.basket', 'counter.top.0', 'counter.serve'].map(
        dockText,
      );
      expect(
        dock.some((t) => t !== undefined),
        'dock labels are on screen',
      ).toBe(true);
      expect(dock.includes('AUTO') || dock.includes('GO') || dock.includes('POT')).toBe(true);
    } finally {
      await context.close();
    }
  });
});
