/** Player-level helpers for the catalogue specs: real taps on audited rectangles. */
import path from 'node:path';
import { expect, type Browser, type Page, type TestInfo } from '../browserTest';
import { createSimState, createStaff, type SimState } from '@nyan-noodle/sim';

export type Size = {
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly touch: boolean;
};
const desktop = (width: number, height: number): Size => ({
  label: `${width}x${height}`,
  width,
  height,
  dpr: 1,
  touch: false,
});
const phone = (width: number, height: number, dpr = 3): Size => ({
  ...desktop(width, height),
  dpr,
  touch: true,
});
export const LAPTOP = desktop(1440, 900);
export const PHONE = phone(390, 844);
export const PHONE_WIDE = phone(844, 390);
export const ANDROID = phone(360, 640);
export const CHECKED: readonly Size[] = [
  LAPTOP,
  desktop(1920, 1080),
  desktop(1280, 720),
  PHONE,
  PHONE_WIDE,
  ANDROID,
];
export const OTHER_REFERENCE: readonly Size[] = [
  phone(820, 1180, 2),
  desktop(1366, 768),
  desktop(2560, 1440),
];

export type Rect = { x: number; y: number; w: number; h: number };
export type Snapshot = {
  cssW: number;
  cssH: number;
  targets: { id: string; cssRect: Rect }[];
  texts: { id: string; text: string; capHeightCss: number; cssRect: Rect; parentRect: Rect }[];
};
type Hooks = {
  __nyanV2: {
    sceneStarts?: number;
    bridgeState: () => {
      phase: string;
      served: number;
      waitingSeats: readonly number[];
    };
    bridgeAdvance: (ms: number) => void;
    bridgeWallet: () => { coins: number };
    drawnText: (id: string) => string | undefined;
  };
  __nyanUi: { snapshot: () => Snapshot };
};
export const snap = (p: Page): Promise<Snapshot> =>
  p.evaluate(() => (window as unknown as Hooks).__nyanUi.snapshot());
export const bridge = (p: Page) =>
  p.evaluate(() => (window as unknown as Hooks).__nyanV2.bridgeState());
export const phase = async (p: Page): Promise<string> => (await bridge(p)).phase;
export const coins = (p: Page): Promise<number> =>
  p.evaluate(() => (window as unknown as Hooks).__nyanV2.bridgeWallet().coins);
export const drawn = (p: Page, id: string): Promise<string | undefined> =>
  p.evaluate((key) => (window as unknown as Hooks).__nyanV2.drawnText(key), id);
export const ids = async (p: Page): Promise<string[]> => (await snap(p)).targets.map((t) => t.id);

export const saveFile = (state: SimState, manualServe = true) => ({
  format: 'nyan-noodle-save-v2',
  v2Version: 1,
  savedAt: '2024-01-01T00:00:00.000Z',
  ftueDone: true,
  pace: '1.5x',
  manualServe,
  state,
});
export const wallet = (state: SimState, fishCoins: number, reputation: number): SimState => ({
  ...state,
  economy: { ...state.economy, fishCoins, reputation },
});
/** Day one: the Cart, 40 coins, no stars. */
export const EARLY = createSimState(42, 'cart');
/** Deep into the game: a full crew, so the Staff tab has two pages. */
export const LATE: SimState = {
  ...wallet(createSimState(42, 'ramen-bar'), 98765, 5),
  unlockedRecipes: ['shoyu', 'miso', 'tonkotsu'],
  menu: ['shoyu', 'miso', 'tonkotsu'],
  mastery: { shoyu: 5, miso: 3, tonkotsu: 1 },
  equipment: { knives: 3, burner: 2, signboard: 1 },
  staff: {
    roster: ['Momo', 'Taro', 'Mochi', 'Kiki', 'Pudding'].map((n, i) =>
      createStaff(i + 1, n, 5 - i),
    ),
  },
};

export type Game = { readonly page: Page; readonly size: Size; readonly errors: string[] };

/** Run `body` in a fresh browser context seeded with `state`; fails on any page error. */
export async function play(
  browser: Browser,
  info: TestInfo,
  size: Size,
  save: unknown,
  body: (game: Game) => Promise<void>,
  largeUi = false,
): Promise<void> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.dpr,
    hasTouch: size.touch,
  });
  try {
    // Seed once, so a reload shows what the game itself wrote.
    await context.addInitScript((text) => {
      if (!location.protocol.startsWith('http') || sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('nyan-noodle/save-v2', text);
    }, JSON.stringify(save));
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const base = process.env.E2E_BASE_PATH ?? '/';
    await page.goto(`${base}?v2=1&seed=42${largeUi ? '&largeUi=1' : ''}`);
    await ready(page);
    await body({ page, size, errors });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
}

export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
}

export async function rectOf(page: Page, id: string): Promise<Rect> {
  let rect: Rect | undefined;
  await expect
    .poll(
      async () => {
        rect = (await snap(page)).targets.find((t) => t.id === id)?.cssRect;
        return !!rect;
      },
      { message: `${id} is on screen` },
    )
    .toBe(true);
  return rect!;
}

export async function press(game: Game, x: number, y: number): Promise<void> {
  if (game.size.touch) await game.page.touchscreen.tap(x, y);
  else await game.page.mouse.click(x, y);
}

/** One real tap or click in the middle of a control that must be there. */
export async function tap(game: Game, id: string): Promise<void> {
  const r = await rectOf(game.page, id);
  await press(game, r.x + r.w / 2, r.y + r.h / 2);
}

export const waitPhase = async (page: Page, want: string): Promise<void> => {
  await expect.poll(() => phase(page), { timeout: 20_000 }).toBe(want);
};

export async function openShop(game: Game): Promise<void> {
  await tap(game, 'title.play');
  await waitPhase(game.page, 'morning');
  await tap(game, 'morning.catalog');
  await rectOf(game.page, 'sheet.close');
}

/** Run the sim clock forward to the closing report. */
export async function finishDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = (window as unknown as Hooks).__nyanV2;
    for (let i = 0; i < 4000 && h.bridgeState().phase === 'service'; i++) h.bridgeAdvance(500);
  });
  await waitPhase(page, 'closing');
}

export const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w - 0.01 &&
  b.x < a.x + a.w - 0.01 &&
  a.y < b.y + b.h - 0.01 &&
  b.y < a.y + a.h - 0.01;

/** Nothing under the open sheet can be pressed, and everything on it is readable. */
export async function expectCleanSheet(page: Page, where: string): Promise<void> {
  const s = await snap(page);
  const names = s.targets.map((t) => t.id);
  const foreign = names.filter(
    (id) => !id.startsWith('catalog.') && id !== 'sheet.close' && id !== 'hud.gear',
  );
  expect(foreign, `${where}: only the sheet and the gear take input`).toEqual([]);
  expect(names.length, where).toBeLessThanOrEqual(11);
  for (const [i, a] of s.targets.entries()) {
    const r = a.cssRect;
    expect(r.x >= 0 && r.y >= 0, `${where}: ${a.id} on screen`).toBe(true);
    expect(r.x + r.w, `${where}: ${a.id} right edge`).toBeLessThanOrEqual(s.cssW + 0.5);
    expect(r.y + r.h, `${where}: ${a.id} bottom edge`).toBeLessThanOrEqual(s.cssH + 0.5);
    for (const b of s.targets.slice(i + 1))
      expect(overlap(r, b.cssRect), `${where}: ${a.id} / ${b.id}`).toBe(false);
  }
  // Ink boxes: cap height, not the 11 px line box.
  const texts = s.texts
    .filter((t) => t.id.startsWith('catalog.'))
    .map((t) => ({ ...t, ink: { ...t.cssRect, h: t.capHeightCss } }));
  expect(texts.length, where).toBeGreaterThan(4);
  for (const [i, a] of texts.entries()) {
    const p = a.parentRect;
    const inside =
      a.ink.x >= p.x - 0.5 &&
      a.ink.y >= p.y - 0.5 &&
      a.ink.x + a.ink.w <= p.x + p.w + 0.5 &&
      a.ink.y + a.ink.h <= p.y + p.h + 0.5;
    expect(inside, `${where}: "${a.text}" (${a.id}) inside its box`).toBe(true);
    for (const b of texts.slice(i + 1))
      expect(overlap(a.ink, b.ink), `${where}: "${a.text}" over "${b.text}"`).toBe(false);
    for (const t of s.targets.filter((t) => !a.id.startsWith(t.id)))
      expect(overlap(a.ink, t.cssRect), `${where}: "${a.text}" under ${t.id}`).toBe(false);
  }
}

export const shot = (page: Page, name: string) =>
  page.screenshot({ path: path.resolve('test-results/catalogue-shots', `${name}.png`) });

/** Morning tray and closing report: every control on screen, apart, and no text under one. */
export async function expectTray(page: Page, where: string, wanted: string[]): Promise<void> {
  const s = await snap(page);
  const names = s.targets.map((t) => t.id);
  for (const id of wanted) expect(names, `${where}: ${id}`).toContain(id);
  const shop = s.targets.find((t) => t.id.endsWith('.catalog'))!.cssRect;
  expect(shop.x >= 0 && shop.x + shop.w <= s.cssW + 0.5, `${where}: Shop on screen`).toBe(true);
  for (const t of s.targets.filter((t) => !t.id.endsWith('.catalog')))
    expect(overlap(shop, t.cssRect), `${where}: Shop / ${t.id}`).toBe(false);
  for (const t of s.texts.filter((t) => /^closing\.[a-zA-Z]+$/.test(t.id))) {
    const ink = { ...t.cssRect, h: t.capHeightCss };
    for (const b of s.targets.filter(
      (b) => b.id !== 'closing.stamp' && b.id.startsWith('closing.'),
    ))
      expect(overlap(ink, b.cssRect), `${where}: "${t.text}" under ${b.id}`).toBe(false);
  }
}
