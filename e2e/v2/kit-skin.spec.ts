/** NN-A1.4: every kit widget must be backed by the packed ui-food-0 atlas
 * frame rather than the G1.5 canvas placeholder, and the atlas must carry the
 * full interface skin (18 icons, 3 stamps, crest). A screenshot per viewport
 * feeds the gallery-capture vision review. */
import path from 'node:path';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE_PATH = process.env.E2E_BASE_PATH ?? '/';

/** The 18 UI icon ids packed into the atlas (`icon/<id>`). */
const ICON_IDS = [
  'coin',
  'star',
  'heart',
  'clock',
  'flame',
  'flow_ember',
  'gear',
  'fullscreen',
  'sound_on',
  'sound_off',
  'check',
  'cross',
  'plus',
  'book_album',
  'blueprint',
  'register',
  'door_noren',
  'sun',
] as const;

type Slice = { key: string; frame: string } | null;
type Textures = {
  loadedAtlas: boolean;
  primary: Slice;
  tool: Slice;
  pill: Slice;
  card: Slice;
  toast: Slice;
  bubble: Slice;
  sheet: Slice;
  modal: Slice;
  tray: Slice;
  tabs: Slice;
  stamp: Slice;
  iconFrames: string[];
  stampFrames: string[];
  crest: boolean;
};
type Hooks = {
  __nyanKit?: {
    layout: () => unknown;
    textures: () => Textures;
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
      (window as unknown as Hooks).__nyanKit?.textures().primary !== null,
    undefined,
    { timeout: 40_000 },
  );
  return page;
}

const expectAtlasBacked = (s: Slice, frame: string) => {
  expect(s, `${frame} slice`).not.toBeNull();
  expect(s!.key, `${frame} texture key`).toBe('ui-food-0');
  expect(s!.frame, `${frame} frame name`).toBe(frame);
};

for (const ref of REFERENCE_VIEWPORTS)
  test(`${ref.label}: every kit widget uses the ui-food-0 atlas (no placeholders)`, async ({
    browser,
  }, testInfo) => {
    const page = await openKit(browser, testInfo, ref.label);
    try {
      const t = await page.evaluate(() => (window as unknown as Hooks).__nyanKit!.textures());

      // The atlas itself is loaded.
      expect(t.loadedAtlas).toBe(true);

      // Every nine-slice widget is drawn from the packed frame, not a placeholder.
      expectAtlasBacked(t.primary, 'ui/btn_hero');
      expectAtlasBacked(t.tool, 'ui/btn_cream');
      expectAtlasBacked(t.pill, 'ui/pill_hud');
      expectAtlasBacked(t.card, 'ui/card_parchment');
      expectAtlasBacked(t.toast, 'ui/toast_lantern');
      expectAtlasBacked(t.bubble, 'ui/bubble_cream');
      expectAtlasBacked(t.sheet, 'ui/sheet_oak');
      expectAtlasBacked(t.modal, 'ui/modal_frame');
      expectAtlasBacked(t.tray, 'ui/tray_wood');
      expectAtlasBacked(t.tabs, 'ui/tab_bookmark');
      expectAtlasBacked(t.stamp, 'ui/tab_bookmark');

      // The full interface skin is packed: all 18 icons, 3 stamps and the crest.
      expect(t.iconFrames).toEqual(ICON_IDS.map((id) => `icon/${id}`));
      expect(t.stampFrames).toEqual([
        'ui/stamp_purrfect',
        'ui/stamp_sold_out',
        'ui/stamp_goal_met',
      ]);
      expect(t.crest).toBe(true);

      // Gallery capture for the vision review ("no placeholder rectangles left").
      await page.screenshot({
        path: path.join('test-results', 'v2-kit-skin', `${ref.label}.png`),
      });
    } finally {
      // A page that stays open keeps drawing beside every later test.
      await page.context().close();
    }
  });
