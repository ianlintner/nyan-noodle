/**
 * NN-G3.6 Gate 1 owner playtest pack. Captures the five phase screenshots for
 * all seven REFERENCE_VIEWPORTS (35 PNGs) and records the live-day FUN-1..3
 * numbers from the actual browser command log into a JSON evidence file.
 *
 * The app's boot hook exposes bridgeCommands() (getRunSnapshot().commandLog),
 * bridgeState().manualServe and the settings JSON export. getRunSnapshot()'s
 * preDayState/choice/manualServe are mirrored by that export plus the known
 * morning deal, so this spec never patches the frozen application code.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { live } from '@nyan-noodle/sim';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE = process.env.E2E_BASE_PATH ?? '/';
const SHOTS = path.resolve('docs/gates/gate1/screenshots');
const EVIDENCE = path.resolve('test-results/gate1-pack');
const PHASES = ['title', 'morning', 'service', 'counter', 'closing'] as const;
type Phase = (typeof PHASES)[number];
type Ref = (typeof REFERENCE_VIEWPORTS)[number];
type Cdp = CDPSession;
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; cssRect: Rect; visible?: boolean };
type Snapshot = { targets: Target[]; texts: Array<{ id: string; text: string }> };
type BridgeState = {
  phase: string;
  day: number;
  tick: number;
  served: number;
  waitingCats: number;
  manualServe: boolean;
  pace: '1x' | '1.5x';
};
type Stamped = { tick: number; cmd: Record<string, unknown> };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => BridgeState;
    bridgeCommands?: () => Stamped[];
    bridgeAdvance?: (deltaMs: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
};
type SaveFile = {
  format: string;
  manualServe: boolean;
  pace: '1x' | '1.5x';
  state: Record<string, unknown>;
};

const state = (page: Page): Promise<BridgeState> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());
const commands = (page: Page): Promise<Stamped[]> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeCommands!());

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
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  (page as Page & { __dialogs?: string[] }).__dialogs = dialogs;
  await page.goto(`${BASE}?v2=1&seed=42`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

async function tap(page: Page, id: string): Promise<void> {
  const rect = await page.evaluate((targetId) => {
    const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
    const target = snap.targets.find((t) => t.id === targetId);
    return target && target.visible !== false ? target.cssRect : null;
  }, id);
  expect(rect, `${id} is a visible tap target`).not.toBeNull();
  await page.mouse.click(rect!.x + rect!.w / 2, rect!.y + rect!.h / 2);
}

async function waitPhase(page: Page, phase: string): Promise<void> {
  await page.waitForFunction(
    (expected) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === expected,
    phase,
    { timeout: 20_000 },
  );
}

/** Advance the sim without wall-clock waiting; leave service in the rush band. */
async function sweepTo(page: Page, targetTick: number): Promise<void> {
  const swept = await page.evaluate((target) => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 900; i++) {
      const s = h.__nyanV2!.bridgeState!();
      if (s.phase !== 'service' || s.tick >= target) break;
      h.__nyanV2!.bridgeAdvance!(500);
    }
    return h.__nyanV2!.bridgeState!().tick;
  }, targetTick);
  expect(swept).toBeGreaterThanOrEqual(targetTick);
}

async function closeDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 1500 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
      h.__nyanV2!.bridgeAdvance!(500);
  });
  await waitPhase(page, 'closing');
}

/** Dispatch one real gesture at an audited target rect (CDP works on all 7 profiles). */
async function gesture(page: Page, cdp: Cdp, ref: Ref, id: string, holdMs = 0): Promise<boolean> {
  const r = await page.evaluate((targetId) => {
    const t = (window as unknown as Hooks)
      .__nyanUi!.snapshot()
      .targets.find((x) => x.id === targetId && x.visible !== false);
    return t ? t.cssRect : null;
  }, id);
  if (!r) return false;
  const x = Math.round(r.x + r.w / 2);
  const y = Math.round(r.y + r.h / 2);
  if (!ref.hasTouch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (holdMs) await page.waitForTimeout(holdMs);
    await page.mouse.up();
    return true;
  }
  const point = [{ x, y, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
}

async function flush(page: Page, n = 12): Promise<void> {
  await page.evaluate((count) => {
    for (let i = 0; i < count; i++) (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100);
  }, n);
}

/** Cook and serve one real bowl; the stamped command log then measures FUN-1..3. */
async function cookBowl(page: Page, cdp: Cdp, ref: Ref, requireServe = true): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
    undefined,
    { timeout: 30_000 },
  );
  if (!(await gesture(page, cdp, ref, 'counter.pot', 580))) return;
  await gesture(page, cdp, ref, 'counter.basket');
  const toppings = await page.evaluate(() =>
    (window as unknown as Hooks)
      .__nyanUi!.snapshot()
      .targets.filter((t) => t.id.startsWith('counter.top.') && t.visible !== false)
      .map((t) => t.id),
  );
  for (const id of toppings) await gesture(page, cdp, ref, id);
  await flush(page);
  if (requireServe)
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().served > 0,
      undefined,
      { timeout: 15_000 },
    );
}

/** Keep cooking through the rush: a real night's worth of stamped commands. */
async function playNight(page: Page, cdp: Cdp, ref: Ref): Promise<void> {
  for (let round = 0; round < 14; round++) {
    await sweepTo(page, Math.min(1000, 340 + round * 50));
    const s = await state(page);
    if (s.phase !== 'service') return;
    if (s.waitingCats === 0) continue;
    await cookBowl(page, cdp, ref, false);
  }
}

async function shot(page: Page, ref: Ref, phase: Phase): Promise<void> {
  await fs.mkdir(SHOTS, { recursive: true });
  await page
    .locator('canvas')
    .first()
    .screenshot({
      path: path.join(SHOTS, `${ref.label}--v2-${phase}.png`),
    });
}

/** Read the real v2 save JSON through the settings UI (no prompt, no app edits). */
async function exportSave(page: Page): Promise<SaveFile> {
  await tap(page, 'hud.gear');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.filter((t) => t.id.startsWith('settings.') && t.visible !== false).length,
      ),
    )
    .toBeGreaterThanOrEqual(10);
  await tap(page, 'settings.save');
  const area = page.locator('textarea');
  await expect(area).toBeVisible();
  const json = await area.inputValue();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(area).toHaveCount(0);
  // The DOM overlay's Close may also dismiss the sheet on small viewports;
  // unpause only when its tap target is still visible.
  const closeRect = await page.evaluate(() => {
    const t = (window as unknown as Hooks)
      .__nyanUi!.snapshot()
      .targets.find((x) => x.id === 'settings.close');
    return t && t.visible !== false ? t.cssRect : null;
  });
  if (closeRect)
    await page.mouse.click(closeRect.x + closeRect.w / 2, closeRect.y + closeRect.h / 2);
  const save = JSON.parse(json) as SaveFile;
  expect(save.format).toBe('nyan-noodle-save-v2');
  return save;
}

/** A full day on one viewport: screenshots, real command log and save export. */
async function playPack(
  browser: Browser,
  info: TestInfo,
  ref: Ref,
): Promise<{ log: Stamped[]; save: SaveFile; choice: Parameters<typeof live.measureLiveDay>[1] }> {
  const { page, context } = await open(browser, info, ref);
  const cdp = await context.newCDPSession(page);
  try {
    expect((await state(page)).phase).toBe('title');
    await shot(page, ref, 'title');

    await tap(page, 'title.play');
    await waitPhase(page, 'morning');
    expect(
      await page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .targets.filter((t) => t.id.startsWith('morning.card.') && t.visible !== false).length,
      ),
    ).toBe(3);
    await shot(page, ref, 'morning');

    await tap(page, 'morning.card.0');
    await waitPhase(page, 'service');
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().tick >= 12,
      undefined,
      { timeout: 30_000 },
    );
    await shot(page, ref, 'service');

    // A counter verb: hold the pot, then stop it with the basket. Screenshots
    // are taken with the counter controls visible and a real gesture recorded.
    const save = await exportSave(page);
    expect(save.manualServe).toBe(false);
    expect((await state(page)).manualServe).toBe(false);
    await cookBowl(page, cdp, ref);
    await sweepTo(page, 340);
    await shot(page, ref, 'counter');
    await playNight(page, cdp, ref);
    const log = await commands(page);
    expect(log.some((entry) => (entry.cmd as { t?: string }).t === 'ladle')).toBe(true);
    await sweepTo(page, 1000);
    await closeDay(page);
    await shot(page, ref, 'closing');
    expect((page as Page & { __dialogs?: string[] }).__dialogs).toEqual([]);

    const seed = (save.state as { seed: number }).seed;
    const day = (save.state as { clock: { day: number } }).clock.day;
    const choice = {
      specialId: live.dealMorningSpecials(seed, day)[0],
      weather: 'clear' as const,
    };
    return { log, save, choice };
  } finally {
    await context.close();
  }
}

test.describe('NN-G3.6 Gate 1 owner playtest pack', () => {
  test.setTimeout(300_000);

  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} captures all five Gate 1 phases`, async ({ browser }, info) => {
      await playPack(browser, info, ref);
      for (const phase of PHASES) {
        const file = path.join(SHOTS, `${ref.label}--v2-${phase}.png`);
        const bytes = await fs.stat(file);
        expect(bytes.size, `${file} is a non-empty screenshot`).toBeGreaterThan(100);
      }
    });
  }

  test('records live FUN-1..3 numbers from the real service command log', async ({
    browser,
  }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { log, save, choice } = await playPack(browser, info, ref);
    // Mirrors bridge.getRunSnapshot(): preDayState + manualServe + commandLog.
    // The export returns the exact pre-day SimState; the settings toggles were
    // never touched, so manualServe stays at its default false for all 7 runs.
    expect(save.manualServe).toBe(false);
    const metrics = live.measureLiveDay(
      save.state as unknown as Parameters<typeof live.measureLiveDay>[0],
      choice,
      log as unknown as Parameters<typeof live.measureLiveDay>[2],
    );
    expect(Number.isFinite(metrics.apm)).toBe(true);
    expect(metrics.maxDeadAirTicks).toBeGreaterThanOrEqual(0);
    expect(metrics.timeToFirstRewardTicks).toBeGreaterThanOrEqual(0);
    await fs.mkdir(EVIDENCE, { recursive: true });
    await fs.writeFile(
      path.join(EVIDENCE, 'gate1-metrics.json'),
      `${JSON.stringify({ choice, manualServe: save.manualServe, ...metrics }, null, 2)}\n`,
    );
  });
});
