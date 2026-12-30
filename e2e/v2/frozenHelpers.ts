/**
 * Shared harness for the NN-FIX regression specs: open a v2 page at a
 * reference viewport, drive phases deterministically, and read drawn/audited
 * UI state. Every reader here returns live browser state, never a fixture.
 */
import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import type { REFERENCE_VIEWPORTS } from './viewports';

export const BASE = process.env.E2E_BASE_PATH ?? '/';
export type Ref = (typeof REFERENCE_VIEWPORTS)[number];
export type Rect = { x: number; y: number; w: number; h: number };
export type Snapshot = {
  texts: Array<{
    id: string;
    text: string;
    capHeightCss: number;
    cssRect: Rect;
    parentRect: Rect;
  }>;
  targets: Array<{ id: string; visible?: boolean; cssRect: Rect }>;
};
export type Bridge = {
  phase: string;
  day: number;
  tick: number;
  served: number;
  waitingCats: number;
  manualServe: boolean;
};
export type Wallet = {
  coins: number;
  reputation: number;
  reportCoins: number;
  reportStars: number;
};
export type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => Bridge;
    bridgeAdvance?: (ms: number) => void;
    bridgeSetTickBudget?: (n: number) => void;
    bridgeWallet?: () => Wallet;
    counterVisibility?: (id: string) => boolean;
    drawnText?: (id: string) => string | undefined;
    drawnVisible?: (id: string) => boolean;
    viewport?: () => {
      stage: Rect;
      cssW: number;
      cssH: number;
      effDpr: number;
      uiZoom: number;
    };
  };
  __nyanUi?: { snapshot: () => Snapshot };
};

export const state = (page: Page): Promise<Bridge> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());
export const drawn = (page: Page, id: string): Promise<string | undefined> =>
  page.evaluate((key) => (window as unknown as Hooks).__nyanV2!.drawnText!(key), id);
export const drawnOn = (page: Page, id: string): Promise<boolean> =>
  page.evaluate((key) => (window as unknown as Hooks).__nyanV2!.drawnVisible!(key), id);
export const auditText = (page: Page, id: string): Promise<string | undefined> =>
  page.evaluate(
    (key) =>
      (window as unknown as Hooks).__nyanUi!.snapshot().texts.find((t) => t.id === key)?.text,
    id,
  );
export const texts = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot().texts.map((t) => t.id));

export async function open(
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
  await page.goto(`${BASE}?v2=1&seed=42`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    {
      timeout: 40_000,
    },
  );
  return { page, context };
}

export async function tap(page: Page, id: string, touch = false): Promise<void> {
  // The target appears on the frame after the phase flips; under load that can
  // be a beat after waitPhase returns, so poll instead of sampling once.
  await page.waitForFunction(
    (key) => (window as unknown as Hooks).__nyanUi!.snapshot().targets.some((x) => x.id === key),
    id,
    { timeout: 20_000 },
  );
  const rect = await page.evaluate((key) => {
    const t = (window as unknown as Hooks).__nyanUi!.snapshot().targets.find((x) => x.id === key);
    return t?.cssRect ?? null;
  }, id);
  expect(rect, `${id} visible`).not.toBeNull();
  const x = rect!.x + rect!.w / 2;
  const y = rect!.y + rect!.h / 2;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

export async function press(page: Page, id: string, holdMs = 0): Promise<void> {
  const rect = await page.evaluate((key) => {
    const t = (window as unknown as Hooks).__nyanUi!.snapshot().targets.find((x) => x.id === key);
    return t?.cssRect ?? null;
  }, id);
  if (!rect) return;
  const x = rect.x + rect.w / 2;
  const y = rect.y + rect.h / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

/** Serve one bowl so coin/tip figures change. */
export async function cookBowl(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as Hooks).__nyanV2!.bridgeState!().day > 0);
  // Headless frames are slow enough that the scene's budget governor drops the
  // sim to 2 ticks/frame. Pin it back to the default 5 so the day advances in
  // bounded wall-clock time before we drive the real holds.
  await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeSetTickBudget?.(5));
  await page
    .waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase !== 'service',
      undefined,
      { timeout: 2_000 },
    )
    .catch(() => undefined);
  // Advance deterministically until a cat is actually waiting: on a busy page
  // the real-time sim may not have seated anyone within the poll window.
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 200; i++) {
      const s = h.__nyanV2!.bridgeState!();
      if (s.phase !== 'service') return;
      if (s.waitingCats > 0 || s.tick >= 800) return;
      h.__nyanV2!.bridgeAdvance!(500);
    }
  });
  await page.waitForFunction(
    () =>
      (window as unknown as Hooks).__nyanV2!.bridgeState!().phase !== 'service' ||
      (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
    undefined,
    { timeout: 30_000 },
  );
  await press(page, 'counter.pot', 580);
  await press(page, 'counter.basket');
  const toppings = (await texts(page)).filter((id) => /^counter\.top\.\d+\.label$/.test(id));
  for (const id of toppings) await press(page, id.replace('.label', ''));
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 12; i++) h.__nyanV2!.bridgeAdvance!(100);
  });
}

export async function waitPhase(page: Page, phase: string): Promise<void> {
  await page.waitForFunction(
    (p) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === p,
    phase,
    {
      timeout: 20_000,
    },
  );
}

export async function closeDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 1500 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
      h.__nyanV2!.bridgeAdvance!(500);
  });
  await waitPhase(page, 'closing');
  // UiScene.syncUi runs on the next frame after the phase flips; wait until
  // the coaster has actually drawn and audited its first report field so a
  // reader cannot sample a half-rendered closing screen.
  await page.waitForFunction(
    () => {
      const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
      return snap.texts.some((t) => t.id === 'closing.customersServed');
    },
    undefined,
    { timeout: 20_000 },
  );
}
