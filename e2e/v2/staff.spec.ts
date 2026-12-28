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

const BASE = process.env.E2E_BASE_PATH ?? '/';
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; zone: string; cssRect: Rect; visible?: boolean };
type Snapshot = {
  cssW: number;
  cssH: number;
  targets: Target[];
  texts: Array<{ id: string; text: string; cssRect: Rect }>;
};
type Stamped = { tick: number; cmd: { t: string; staff?: number; cat?: number } };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => { phase: string; tick: number; served: number; waitingCats: number };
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
    {
      timeout: 40_000,
    },
  );
  return { page, context };
}

const snap = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot());
const phase = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase);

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
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(1000));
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
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100));
      const cmds = await page.evaluate(() =>
        (window as unknown as Hooks).__nyanV2!.bridgeCommands!(),
      );
      const pepCmd = cmds.at(-1)?.cmd as { t: string; staff?: number } | undefined;
      expect(pepCmd?.t).toBe('pep');
      expect(pepCmd?.staff, 'dock Pep addresses the persistent staff id').toBe(1);
      // The world zone carries the same persistent id, not its compacted slot.
      const worldStaff = (await snap(page)).targets.find((t) => t.id === 'world.staff.1');
      if (worldStaff) {
        const n = await page.evaluate(
          () => (window as unknown as Hooks).__nyanV2!.bridgeCommands!().length,
        );
        await tap(page, 'world.staff.1');
        await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100));
        const worldCmds = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeCommands!(),
        );
        const cmd = worldCmds
          .slice(n)
          .map((c) => c.cmd)
          .find((c) => c.t === 'pep') as { staff?: number } | undefined;
        expect(cmd?.staff, 'world Pep addresses the second hire by id').toBe(2);
      }
      // Gold-rim orders carry the '*' marker; routine bowls never do. Advance
      // the simulated clock while polling because arrival cadence is seeded.
      await expect
        .poll(
          async () => {
            const seen = (await snap(page)).texts.some((t) => t.text.includes('*'));
            if (!seen)
              await page.evaluate(() =>
                (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(1500),
              );
            return seen;
          },
          { timeout: 45_000 },
        )
        .toBe(true);
      await page.screenshot({ path: path.join('test-results', 'desktop-1920--v2-ramen-bar.png') });
    } finally {
      await context.close();
    }
  });
});
