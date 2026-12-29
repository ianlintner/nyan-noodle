/**
 * G3.4 day-loop proof: title -> morning -> service -> closing -> next day on
 * three profiles, with settings export/import and no browser prompt. Captures
 * phone-portrait--v2-title.png / --v2-morning.png / --v2-closing.png.
 */
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '../browserTest';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE = process.env.E2E_BASE_PATH ?? '/';
const SHOTS = path.resolve('test-results/v2-dayloop');
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; visible?: boolean; cssRect: Rect };
type Snapshot = { targets: Target[]; texts: Array<{ id: string; text: string }> };
type BridgeState = {
  phase: string;
  day: number;
  tick: number;
  ftueDone: boolean;
  served: number;
  pace: '1x' | '1.5x';
  manualServe: boolean;
};
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => BridgeState;
    bridgeAdvance?: (deltaMs: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
};

const PROFILES = REFERENCE_VIEWPORTS.filter((r) =>
  ['phone-portrait', 'tablet-portrait', 'desktop-1920'].includes(r.label),
);

async function open(
  browser: Browser,
  info: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
  query = '',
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
  await page.goto(`${BASE}?v2=1&seed=42${query}`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

const state = (page: Page): Promise<BridgeState> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());

async function tap(page: Page, id: string, touch = false): Promise<void> {
  const rect = await page.evaluate((targetId) => {
    const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
    const target = snap.targets.find((t) => t.id === targetId);
    return target && target.visible !== false ? target.cssRect : null;
  }, id);
  expect(rect, `${id} is a visible tap target`).not.toBeNull();
  const x = rect!.x + rect!.w / 2;
  const y = rect!.y + rect!.h / 2;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function waitPhase(page: Page, phase: string): Promise<void> {
  await page.waitForFunction(
    (expected) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === expected,
    phase,
    { timeout: 20_000 },
  );
}

/** Run the sim to closing without waiting 125 real seconds. */
async function closeDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 1500 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
      h.__nyanV2!.bridgeAdvance!(500);
  });
  await waitPhase(page, 'closing').catch(async (error) => {
    const s = await state(page);
    throw new Error(`closeDay stuck: ${JSON.stringify(s)} (${String(error)})`);
  });
}

/** Sweep a real service day to the rush boundary without wall-clock waiting. */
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
  expect(swept, `swept through tick ${targetTick}`).toBeGreaterThanOrEqual(targetTick);
}

async function shot(page: Page, name: string): Promise<void> {
  await page
    .locator('canvas')
    .first()
    .screenshot({ path: path.join(SHOTS, name) });
}

const visibleSettings = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (window as unknown as Hooks)
        .__nyanUi!.snapshot()
        .targets.filter((t) => t.id.startsWith('settings.') && t.visible !== false).length,
  );

async function settingsProof(page: Page): Promise<void> {
  const before = await state(page);
  await tap(page, 'hud.gear');
  await expect.poll(() => visibleSettings(page)).toBeGreaterThanOrEqual(10);
  await tap(page, 'settings.pace');
  await tap(page, 'settings.serve');
  await tap(page, 'settings.mute');
  await tap(page, 'settings.musDec');
  await tap(page, 'settings.sfxInc');
  await tap(page, 'settings.save');
  const area = page.locator('textarea');
  await expect(area).toBeVisible();
  const json = await area.inputValue();
  expect(json).toContain('nyan-noodle-save-v2');
  // Exercise the import path with a real (valid) field change.
  const edited = JSON.parse(json) as { ftueDone: boolean };
  edited.ftueDone = true;
  await area.fill(JSON.stringify(edited));
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(area).toHaveCount(0);
  expect((await state(page)).ftueDone).toBe(true);
  // An import during service ends that day: the sheet is gone and the morning
  // cards are up, so the player starts the imported save's day (NN-G4.1).
  await waitPhase(page, 'morning');
  await expect.poll(() => visibleSettings(page)).toBe(0);
  await tap(page, 'morning.card.0');
  await waitPhase(page, 'service');
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2!.bridgeState!().tick >= 3,
    undefined,
    { timeout: 30_000 },
  );
  // An open sheet pauses the day; its own close control must unpause.
  await tap(page, 'hud.gear');
  await expect.poll(() => visibleSettings(page)).toBeGreaterThanOrEqual(10);
  const paused = (await state(page)).tick;
  await page.waitForTimeout(500);
  expect((await state(page)).tick).toBe(paused);
  await tap(page, 'settings.close');
  await page.waitForFunction(
    (tick) => (window as unknown as Hooks).__nyanV2!.bridgeState!().tick > tick,
    paused,
    { timeout: 30_000 },
  );
  const after = await state(page);
  expect(after.pace).not.toBe(before.pace);
  expect(after.manualServe).not.toBe(before.manualServe);
  expect((page as Page & { __dialogs?: string[] }).__dialogs).toEqual([]);
}

test.describe('v2 three-day loop', () => {
  test.setTimeout(300_000);
  for (const ref of PROFILES) {
    test(`${ref.label} plays three days through every phase`, async ({ browser }, info) => {
      const { page, context } = await open(browser, info, ref);
      try {
        expect((await state(page)).phase).toBe('title');
        const label = await page.evaluate(
          () =>
            (window as unknown as Hooks)
              .__nyanUi!.snapshot()
              .texts.find((t) => t.id === 'title.play.label')?.text,
        );
        expect(label).toBe('Play');
        if (ref.label === 'phone-portrait') await shot(page, 'phone-portrait--v2-title.png');

        await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        const cards = await page.evaluate(
          () =>
            (window as unknown as Hooks)
              .__nyanUi!.snapshot()
              .targets.filter((t) => t.id.startsWith('morning.card.') && t.visible !== false)
              .length,
        );
        expect(cards).toBe(3);
        if (ref.label === 'phone-portrait') await shot(page, 'phone-portrait--v2-morning.png');

        for (let day = 1; day <= 3; day++) {
          if (day > 1) {
            await waitPhase(page, 'morning');
            // Cards register on the next UI frame; avoid a race under parallel load.
            await expect
              .poll(() =>
                page.evaluate(
                  () =>
                    (window as unknown as Hooks)
                      .__nyanUi!.snapshot()
                      .targets.filter((t) => t.id.startsWith('morning.card.')).length,
                ),
              )
              .toBe(3);
          }
          await tap(page, 'morning.card.0');
          await waitPhase(page, 'service');
          await page.waitForFunction(
            () => (window as unknown as Hooks).__nyanV2!.bridgeState!().tick >= 12,
            undefined,
            { timeout: 30_000 },
          );
          if (day === 1) await settingsProof(page);
          await sweepTo(page, 1000); // Gate 1 soak: cross the rush boundary.
          await closeDay(page);
          // The phase flips before the next UI frame draws the report.
          await expect
            .poll(() =>
              page.evaluate(() =>
                (window as unknown as Hooks)
                  .__nyanUi!.snapshot()
                  .texts.some((t) => t.id === 'closing.customersServed'),
              ),
            )
            .toBe(true);
          const report = await page.evaluate(() => {
            const texts = (window as unknown as Hooks).__nyanUi!.snapshot().texts;
            return Object.fromEntries(
              texts
                .filter((t) => t.id.startsWith('closing.') && t.id.endsWith('Bowls') === false)
                .map((t) => [t.id, t.text]),
            );
          });
          expect(report['closing.customersServed']).toMatch(/^SERVED: \d+$/);
          expect(report['closing.revenue']).toMatch(/^SALES: \d+$/);
          expect(report['closing.profit']).toMatch(/^PROFIT: -?\d+$/);
          expect(report['closing.stockLeft']).toMatch(/^STOCK: \d+$/);
          // settle() advances the persisted clock when the day closes.
          expect((await state(page)).day).toBe(day + 1);
          if (ref.label === 'phone-portrait' && day === 1)
            await shot(page, 'phone-portrait--v2-closing.png');
          if (day < 3) {
            await tap(page, 'closing.nextDay');
            await waitPhase(page, 'morning');
          }
        }
        expect(typeof (await state(page)).ftueDone).toBe('boolean');
        expect((page as Page & { __dialogs?: string[] }).__dialogs).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  test('a settled save reloads to Continue and returns to the unsettled day', async ({
    browser,
  }, info) => {
    const ref = PROFILES[0]!;
    const { page, context } = await open(browser, info, ref);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      await closeDay(page);
      const dayBefore = (await state(page)).day;
      await page.reload();
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      const text = await page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()
            .texts.find((t) => t.id === 'title.play.label')?.text,
      );
      expect(text).toBe('Continue');
      expect((await state(page)).day).toBe(dayBefore);
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      expect((await state(page)).day).toBe(dayBefore);
    } finally {
      await context.close();
    }
  });
});

// At 360×640 the save editor sits over live Phaser controls. A single tap
// used to reopen Save and apply the fresh export instead of the pasted text.
for (const input of ['touch', 'mouse'] as const) {
  test(`save editor owns ${input} input at 360x640`, async ({ browser }, info) => {
    test.setTimeout(90_000);
    const phone = REFERENCE_VIEWPORTS.find((ref) => ref.label === 'phone-android')!;
    const { page, context } = await open(browser, info, phone);
    const press = (id: string) => tap(page, id, input === 'touch');
    const button = (name: string) => {
      const el = page.getByRole('button', { name, exact: true });
      return input === 'touch' ? el.tap() : el.click();
    };
    try {
      await press('title.play');
      await waitPhase(page, 'morning');
      await press('morning.card.0');
      await waitPhase(page, 'service');
      await press('hud.gear');
      await press('settings.save');
      const area = page.locator('textarea');
      const saved = await area.inputValue();
      const paused = await state(page);
      await area.fill('{}');
      await button('Apply');
      expect(await state(page)).toEqual(paused);
      await expect(area).toHaveValue('{}');
      await expect(page.getByRole('alert')).toContainText(/invalid save/i);

      // Editing over the pace control must not change it. Closing the editor
      // returns to the paused sheet, not to a running or restarted day.
      await press('settings.pace');
      await button('Close');
      await expect(area).toHaveCount(0);
      expect(await visibleSettings(page)).toBeGreaterThan(0);
      expect(await state(page)).toEqual(paused);
      await press('settings.save');
      const edited = JSON.parse(saved) as { manualServe: boolean };
      edited.manualServe = !paused.manualServe;
      await area.fill(JSON.stringify(edited));
      await button('Apply');
      await expect(area).toHaveCount(0);
      await waitPhase(page, 'morning');
      expect((await state(page)).manualServe).toBe(edited.manualServe);
      expect(await visibleSettings(page)).toBe(0);
    } finally {
      await context.close();
    }
  });
}

test('rotate with an edit pending when only CSS box observation is available', async ({
  browser,
}, info) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // WebKit 18.5 throws synchronously on the optional device-pixel box.
    await page.addInitScript(() => {
      const observe = ResizeObserver.prototype.observe;
      ResizeObserver.prototype.observe = function (target, options) {
        if (options?.box === 'device-pixel-content-box') throw new TypeError('unsupported box');
        observe.call(this, target, options);
      };
    });
    await page.goto(`${BASE}?v2=1&seed=42`);
    await page.waitForFunction(() => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1);
    await tap(page, 'title.play', true);
    await waitPhase(page, 'morning');
    await tap(page, 'morning.card.0', true);
    await waitPhase(page, 'service');
    await tap(page, 'hud.gear', true);
    await tap(page, 'settings.save', true);
    const area = page.getByRole('textbox', { name: 'Save data' });
    await area.fill('unfinished');
    const paused = await state(page);
    await page.setViewportSize({ width: 640, height: 360 });
    await expect(page.locator('canvas')).toHaveCSS('width', '640px');
    await expect(area).toHaveValue('unfinished');
    await page.keyboard.press('Escape');
    await expect(area).toHaveCount(0);
    expect(await state(page)).toEqual(paused);
    await tap(page, 'settings.close', true);
    await expect.poll(async () => (await state(page)).tick).toBeGreaterThan(paused.tick);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
