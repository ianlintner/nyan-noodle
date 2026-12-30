import { expect, test, type Page } from '../browserTest';
import { auditText, BASE, drawn, type Hooks, open, state, tap, waitPhase } from './frozenHelpers';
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
      await expect.poll(() => visibleSettings(page)).toBe(0);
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
      const rejected = new WeakSet<ResizeObserver>();
      ResizeObserver.prototype.observe = function (target, options) {
        if (options?.box === 'device-pixel-content-box') {
          rejected.add(this);
          throw new TypeError('unsupported box');
        }
        observe.call(this, target, options);
        if (target.id === 'game' && !options && rejected.has(this)) {
          target.setAttribute('data-fallback-observed', 'yes');
        }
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
    await expect(page.locator('#game')).toHaveAttribute('data-fallback-observed', 'yes');
    const canvas = page.locator('canvas');
    await expect(canvas).toHaveCSS('width', '640px');
    await expect(canvas).toHaveJSProperty('width', 640 * 3);
    await expect(canvas).toHaveJSProperty('height', 360 * 3);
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

// On mobile the keyboard can shrink or pan the visible part of the page
// without resizing the layout viewport (or changing dvh).
test('save controls follow the keyboard and viewport pan without losing an edit', async ({
  browser,
}, info) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: { width: 640, height: 360 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(`${BASE}?v2=1&seed=42`);
    await page.waitForFunction(() => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1);
    await tap(page, 'title.play', true);
    await waitPhase(page, 'morning');
    await tap(page, 'morning.card.0', true);
    await waitPhase(page, 'service');
    await tap(page, 'hud.gear', true);
    await tap(page, 'settings.save', true);
    const paused = await state(page);
    const area = page.getByRole('textbox', { name: 'Save data' });
    await area.fill('{}');
    const check = async (event: 'resize' | 'scroll', top: number) => {
      await page.evaluate(
        ({ event, top }) => {
          const view = window.visualViewport!;
          for (const [key, value] of Object.entries({ height: 240, offsetTop: top })) {
            Object.defineProperty(view, key, { configurable: true, value });
          }
          view.dispatchEvent(new Event(event));
        },
        { event, top },
      );
      await expect
        .poll(() =>
          page.getByRole('dialog').evaluate((dialog) => {
            const v = window.visualViewport!;
            const b = dialog.getBoundingClientRect();
            return (
              b.top >= v.offsetTop &&
              b.bottom <= v.offsetTop + v.height &&
              dialog.scrollHeight <= dialog.clientHeight + 1
            );
          }),
        )
        .toBe(true);
      await expect(area).toHaveValue('{}');
    };
    await check('resize', 0);
    await check('scroll', 96);
    await page.getByRole('button', { name: 'Apply', exact: true }).tap();
    await expect(page.getByRole('alert')).toContainText(/invalid save/i);
    await check('scroll', 0);
    await page.getByRole('button', { name: 'Close', exact: true }).tap();
    await expect(area).toHaveCount(0);
    expect(await state(page)).toEqual(paused);
  } finally {
    await context.close();
  }
});

// The host window sees the keyboard, but its same-origin iframe keeps the
// full layout height. Exercise a real frame with a header above it.
test('the save editor stays above the keyboard in an arcade frame', async ({ browser }, info) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: { width: 640, height: 400 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.route('**/arcade-test', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<iframe name="game" src="${BASE}?v2=1&seed=42" style="position:fixed;inset:40px 0 0;border:none;width:100%;height:360px"></iframe>`,
      }),
    );
    await page.goto(`${BASE}arcade-test`);
    const game = page.frame({ name: 'game' })!;
    for (const key of ['title.play', 'morning.card.0', 'hud.gear', 'settings.save']) {
      const target = await game.waitForFunction(
        (id) =>
          (window as unknown as Hooks).__nyanUi
            ?.snapshot()
            .targets.find((t) => t.id === id && t.visible !== false)?.cssRect,
        key,
      );
      const rect = (await target.jsonValue())!;
      await page.touchscreen.tap(rect.x + rect.w / 2, 40 + rect.y + rect.h / 2);
    }
    const area = game.getByRole('textbox', { name: 'Save data' });
    await area.fill('{}');
    await page.evaluate(() => {
      const view = window.visualViewport!;
      Object.defineProperty(view, 'height', { configurable: true, value: 240 });
      view.dispatchEvent(new Event('resize'));
    });
    // Playwright returns these coordinates relative to the outer page.
    for (const name of ['Apply', 'Close']) {
      const button = game.getByRole('button', { name, exact: true });
      await expect
        .poll(async () => {
          const b = await button.boundingBox();
          return b && b.y >= 40 && b.height >= 44 && b.y + b.height <= 240;
        })
        .toBe(true);
      await expect(area).toHaveValue('{}');
      await button.tap();
      if (name === 'Apply') await expect(game.getByRole('alert')).toContainText(/invalid save/i);
    }
    await expect(area).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// A transient dialog failure must not strand a hidden editor over Settings.
for (const reopen of [false, true]) {
  const when = reopen ? 'after reopening Settings' : 'immediately';
  test(`Native dialog failure: retry Save ${when}`, async ({ browser }, info) => {
    test.setTimeout(90_000);
    const phone = REFERENCE_VIEWPORTS.find((ref) => ref.label === 'phone-android')!;
    const { page, context } = await open(browser, info, phone);
    try {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await tap(page, 'title.play', true);
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0', true);
      await waitPhase(page, 'service');
      await tap(page, 'hud.gear', true);
      await expect.poll(() => visibleSettings(page)).toBeGreaterThan(0);
      const status = () => drawn(page, 'settings.status');
      const summary = await status();
      expect(summary).toMatch(/^MUS /);
      await page.evaluate(() => {
        const original = HTMLDialogElement.prototype.showModal;
        HTMLDialogElement.prototype.showModal = function () {
          HTMLDialogElement.prototype.showModal = original;
          document.body.dataset.openAttempted = 'yes';
          throw new DOMException('Opening failed', 'InvalidStateError');
        };
      });
      await tap(page, 'settings.save', true);
      await expect(page.locator('body')).toHaveAttribute('data-open-attempted', 'yes');
      await expect(page.locator('dialog.save-editor')).toHaveCount(0);
      await expect.poll(status).toBe('Save unavailable');

      if (reopen) {
        // A failed attempt belongs to this visit, not the next Settings sheet.
        await tap(page, 'settings.close', true);
        await expect.poll(() => visibleSettings(page)).toBe(0);
        await tap(page, 'hud.gear', true);
        await expect.poll(() => visibleSettings(page)).toBeGreaterThan(0);
        await expect.poll(status).toBe(summary);
      }
      expect(await auditText(page, 'settings.status')).toBe(await status());

      await tap(page, 'settings.save', true);
      await expect(page.getByRole('textbox', { name: 'Save data' })).toBeVisible();
      await page.getByRole('button', { name: 'Close', exact: true }).tap();
      await expect(page.locator('dialog.save-editor')).toHaveCount(0);
      await expect.poll(status).toBe(summary);
      expect(await auditText(page, 'settings.status')).toBe(summary);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
