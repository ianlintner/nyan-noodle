import path from 'node:path';
import { createSave, createSimState, serializeSave } from '@nyan-noodle/sim';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';

type WindowHooks = { __nyanV2?: { sceneStarts: number } };
const cartSave = serializeSave(
  createSave(createSimState(1, 'cart'), new Date('2026-01-02T00:00:00.000Z').toISOString()),
);

async function openRoom(
  browser: Browser,
  testInfo: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
  query: string,
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`?v2=1&${query}`);
  await page.waitForFunction(
    () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

test.describe('five shop rooms', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`grand hall frames on ${ref.label}`, async ({ browser }, testInfo) => {
      const { page, context } = await openRoom(browser, testInfo, ref, 'room=grand-hall');
      await expect(page.locator('canvas')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(
            () => document.querySelector('canvas')!.getBoundingClientRect().width > 100,
          ),
        )
        .toBe(true);
      const shot = path.join('test-results', `${ref.label}--v2-grand-hall.png`);
      await page.screenshot({ path: shot });
      expect((await page.screenshot()).length).toBeGreaterThan(1000);
      await context.close();
    });
  }

  test('preview neither loads nor overwrites a seeded Cart save', async ({ browser }, testInfo) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: ref.viewport,
      deviceScaleFactor: ref.deviceScaleFactor,
      hasTouch: ref.hasTouch,
    });
    await context.addInitScript(
      ({ key, value }) => {
        localStorage.setItem(key, value);
        const req = indexedDB.open('nyan-noodle', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => {
          const db = req.result;
          db.transaction('kv', 'readwrite').objectStore('kv').put(value, key);
        };
      },
      { key: 'nyan-noodle/save-v2', value: cartSave },
    );
    const page = await context.newPage();
    await page.goto('?v2=1&room=grand-hall');
    await page.waitForFunction(
      () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
      undefined,
      { timeout: 40_000 },
    );
    await page.waitForTimeout(500);
    const stored = await page.evaluate(async () => {
      const key = 'nyan-noodle/save-v2';
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('nyan-noodle', 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const idb = await new Promise<string | null>((resolve, reject) => {
        const req = db.transaction('kv', 'readonly').objectStore('kv').get(key);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => reject(req.error);
      });
      return { idb, ls: localStorage.getItem(key) };
    });
    expect(stored.idb).toBe(cartSave);
    expect(stored.ls).toBe(cartSave);
    await context.close();
  });
});
