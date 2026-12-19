/** NN-A1.4: the kit gallery's primary button must be backed by the packed
 * ui-food-0 atlas frame rather than the G1.5 canvas placeholder. */
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE_PATH = process.env.E2E_BASE_PATH ?? '/';
type Hooks = {
  __nyanKit?: {
    layout: () => unknown;
    textures: () => { loadedAtlas: boolean; primaryKey: string; primaryFrame: string };
  };
};

async function openKit(browser: Browser, testInfo: TestInfo, label: string): Promise<Page> {
  const ref = REFERENCE_VIEWPORTS.find((r) => r.label === label)!;
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`${BASE_PATH}?v2=1&scene=kit`);
  await page.waitForFunction(
    () =>
      (window as unknown as Hooks).__nyanKit?.layout() !== undefined &&
      (window as unknown as Hooks).__nyanKit?.textures().primaryKey !== '',
    undefined,
    { timeout: 40_000 },
  );
  return page;
}

for (const ref of REFERENCE_VIEWPORTS)
  test(`${ref.label}: primary button uses the ui-food-0 atlas`, async ({ browser }, testInfo) => {
    const page = await openKit(browser, testInfo, ref.label);
    const textures = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.textures());
    expect(textures.loadedAtlas).toBe(true);
    expect(textures.primaryKey).toBe('ui-food-0');
    expect(textures.primaryFrame).toBe('ui/btn_hero');
  });
