/** Shared steps for the five-shop browser proofs. Non-spec helper. */
import { activeSeats, defaultItems, type ShopTierId } from '@nyan-noodle/sim';
import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import type { RefViewport } from './viewports';

export const TIERS: readonly ShopTierId[] = [
  'cart',
  'stall',
  'small-shop',
  'ramen-bar',
  'grand-hall',
];
export const ROOM: Readonly<Record<ShopTierId, { w: number; h: number }>> = {
  cart: { w: 224, h: 256 },
  stall: { w: 288, h: 288 },
  'small-shop': { w: 384, h: 352 },
  'ramen-bar': { w: 480, h: 384 },
  'grand-hall': { w: 576, h: 448 },
};
export type Rect = { x: number; y: number; w: number; h: number };
type Box = { id: string; cssRect: Rect };
export type Stamped = { tick: number; cmd: { t: string; cat?: number } };
type Viewport = { stage: Rect; effDpr: number; uiZoom: number };
type Hooks = {
  __nyanV2: {
    sceneStarts: number;
    bridgeState: () => {
      phase: string;
      day: number;
      tick: number;
      waitingCats: number;
      waitingSeats: number[];
    };
    bridgeCommands: () => Stamped[];
    bridgeAdvance: (ms: number) => void;
    bridgeWallet: () => { coins: number };
    cameraZoom: () => number;
    cameraScroll: () => { x: number; y: number };
    viewport: () => Viewport;
  };
  __nyanUi: { snapshot: () => { targets: Box[]; texts: (Box & { text: string })[] } };
};
/** One consistent frame: camera, targets and texts are read in the same task. */
export type Frame = {
  zoom: number;
  scroll: { x: number; y: number };
  vp: Viewport;
  targets: Box[];
  texts: (Box & { text: string })[];
  state: { phase: string; day: number; tick: number; waitingCats: number; waitingSeats: number[] };
};

export async function boot(page: Page, query: string): Promise<void> {
  await page.goto(`${process.env.E2E_BASE_PATH ?? '/'}?v2=1&${query}`);
  await page.waitForFunction(
    () => (window as unknown as Partial<Hooks>).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
}

export async function openRoom(
  browser: Browser,
  info: TestInfo,
  ref: RefViewport,
  query: string,
): Promise<{ page: Page; context: BrowserContext; errors: string[] }> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page, query);
  return { page, context, errors };
}

export const frame = (page: Page): Promise<Frame> =>
  page.evaluate(() => {
    const { __nyanV2: v2, __nyanUi: ui } = window as unknown as Hooks;
    const { targets, texts } = ui.snapshot();
    const { x, y } = v2.cameraScroll();
    const vp = v2.viewport();
    return {
      zoom: v2.cameraZoom(),
      scroll: { x, y },
      vp: { stage: { ...vp.stage }, effDpr: vp.effDpr, uiZoom: vp.uiZoom },
      targets,
      texts,
      state: v2.bridgeState(),
    };
  });
export const commands = (page: Page): Promise<Stamped[]> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2.bridgeCommands());
export const coins = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2.bridgeWallet().coins);
export const textOf = async (page: Page, id: string): Promise<string | undefined> =>
  (await frame(page)).texts.find((t) => t.id === id)?.text;

export async function tap(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => (await frame(page)).targets.some((t) => t.id === id), {
      message: `${id} is a visible tap target`,
    })
    .toBe(true);
  const { cssRect: r } = (await frame(page)).targets.find((t) => t.id === id)!;
  await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
}
export async function waitPhase(page: Page, phase: string): Promise<void> {
  await expect.poll(async () => (await frame(page)).state.phase, { timeout: 20_000 }).toBe(phase);
}
export async function startDay(page: Page): Promise<void> {
  if ((await frame(page)).state.phase === 'title') await tap(page, 'title.play');
  await waitPhase(page, 'morning');
  await tap(page, 'morning.card.0');
  await waitPhase(page, 'service');
}
/** Run the live sim to `tick` without waiting for the clock. */
export const advanceTo = (page: Page, tick: number): Promise<void> =>
  page.evaluate((target) => {
    const v2 = (window as unknown as Hooks).__nyanV2;
    for (let i = 0; i < 3000; i++) {
      const s = v2.bridgeState();
      if (s.phase !== 'service' || s.tick >= target) break;
      v2.bridgeAdvance(100);
    }
  }, tick);

/** Room texels -> CSS px, the way the camera of `f` shows them. */
export const toCss = (f: Frame, p: { x: number; y: number }): { x: number; y: number } => ({
  x: (f.vp.stage.x + (p.x - f.scroll.x) * f.zoom) / f.vp.effDpr,
  y: (f.vp.stage.y + (p.y - f.scroll.y) * f.zoom) / f.vp.effDpr,
});
export const stageCss = (f: Frame): Rect => ({
  x: f.vp.stage.x / f.vp.effDpr,
  y: f.vp.stage.y / f.vp.effDpr,
  w: f.vp.stage.w / f.vp.effDpr,
  h: f.vp.stage.h / f.vp.effDpr,
});
/** Middle of the cat on a stool, worked out from the sim layout alone: the
 * sprite covers 20 to 60 texels above the bottom of its stool. */
export function catMiddle(tier: ShopTierId, seat: number): { x: number; y: number } {
  if (tier === 'cart') return { x: 80 + seat * 64, y: 160 - 40 };
  const stool = activeSeats(tier, defaultItems(tier))[seat]!;
  return { x: 32 + stool.x * 32 + 16, y: 32 + (stool.y + 1) * 32 - 40 };
}

/** Every rule for cat targets, checked on what the player can really see and tap. */
export function expectCatTargets(f: Frame, tier: ShopTierId, what: string): number[] {
  const stage = stageCss(f);
  const cats = f.targets.filter((t) => t.id.startsWith('world.cat.'));
  const seats = cats.map((t) => Number(t.id.split('.')[2]));
  expect(cats.length, `${what}: at most four cat targets`).toBeLessThanOrEqual(4);
  const ui = f.vp.uiZoom / f.vp.effDpr;
  cats.forEach(({ cssRect: r }, i) => {
    expect(r.x, what).toBeGreaterThanOrEqual(stage.x - 0.01);
    expect(r.y, what).toBeGreaterThanOrEqual(stage.y - 0.01);
    expect(r.x + r.w, what).toBeLessThanOrEqual(stage.x + stage.w + 0.01);
    expect(r.y + r.h, what).toBeLessThanOrEqual(stage.y + stage.h + 0.01);
    const cat = toCss(f, catMiddle(tier, seats[i]!));
    expect(Math.abs(r.x + r.w / 2 - cat.x), `${what}: on its cat`).toBeLessThanOrEqual(15 * ui);
    expect(Math.abs(r.y + r.h / 2 - cat.y), `${what}: on its cat`).toBeLessThanOrEqual(15 * ui);
    for (const { cssRect: o } of cats.slice(i + 1)) {
      const gap = Math.max(
        o.x - (r.x + r.w),
        r.x - (o.x + o.w),
        o.y - (r.y + r.h),
        r.y - (o.y + o.h),
      );
      expect(gap, `${what}: 8 CSS px between targets`).toBeGreaterThanOrEqual(7.99);
    }
    // The bubble belongs to this cat: some part of it is right above the cat's middle.
    const bubble = f.texts.find((t) => t.id === `order.bubble.${seats[i]}.label`);
    expect(bubble, `${what}: seat ${seats[i]} has its order bubble`).toBeDefined();
    const mid = bubble!.cssRect.x + bubble!.cssRect.w / 2;
    expect(Math.abs(mid - cat.x), `${what}: bubble over its cat`).toBeLessThanOrEqual(15.5 * ui);
  });
  const bubbles = f.texts.filter((t) => t.id.startsWith('order.bubble.'));
  expect(bubbles, `${what}: no bubble without a target`).toHaveLength(cats.length);
  return seats;
}
