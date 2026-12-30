import { expect, test, type Page } from '../browserTest';
import { BASE, type Hooks, open, state, tap, waitPhase } from './frozenHelpers';
import { REFERENCE_VIEWPORTS } from './viewports';

const visibleSettings = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (window as unknown as Hooks)
        .__nyanUi!.snapshot()
        .targets.filter((t) => t.id.startsWith('settings.') && t.visible !== false).length,
  );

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
      const area = page.getByRole('textbox', { name: 'Save data' });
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
      await expect(area).toHaveValue('{}');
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
