import { test, type Page, type TestInfo } from './browserTest';

/**
 * First-run coaching: a fresh settings slot shows one callout per scene, and every coached
 * screen exposes a "?" with keyboard/touch controls. Phaser text lives on the canvas, so the
 * assertions read the small read-only debug snapshot instead of DOM selectors.
 */
export interface Snapshot {
  seen: string[];
  open: 'callout' | 'help' | null;
  id: string | null;
  text: string | null;
  calloutBounds: { id: string; x: number; y: number; w: number; h: number } | null;
}
export interface W {
  __nyan?: {
    registry: { get(key: string): unknown };
    scene: { getScenes(activeOnly: boolean): PhaserScene[] };
  };
  __nyanTitle?: { newGame(): void; continueGame(): Promise<void> };
  __nyanPrep?: {
    openShop(): void;
    refresh(): void;
    message(): string;
    forceBroke(): void;
    buy(n: number): void;
  };
  __nyanService?: { openDoors(): void };
  __nyanShop?: { setSpeed(n: number): void };
  __nyanReport?: { upgrades(): void };
  __nyanSession?: { state: { lastReport?: { day: number } | null }; update(state: unknown): void };
  __nyanCoach?: { snapshot(): Snapshot; flush(): Promise<void>; reset(): Promise<void> };
  __nyanGoals?: { forceGrandOpening(): string };
}

/** Live Phaser display-list boxes read from the browser, not from a debug constant. */
export interface PhaserScene {
  scene: { key: string };
  children: {
    list: {
      type: string;
      name: string;
      depth: number;
      text?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      list?: { text?: string }[];
      getBounds?(): { x: number; y: number; width: number; height: number };
    }[];
  };
}
export interface UiBox {
  type: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

test.use({ viewport: { width: 1280, height: 720 } });

export const flag = (page: Page, key: string) =>
  page.waitForFunction((k) => (window as unknown as W).__nyan?.registry.get(k) === true, key, {
    timeout: 40_000,
  });
export const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => (window as unknown as W).__nyanCoach!.snapshot());

/** Set a late-game day/coin count and refresh Prep so rendered header boxes re-measure. */
export async function setLateGameHeader(page: Page, day: number, coins: number): Promise<void> {
  await page.evaluate(
    ([d, c]) => {
      const win = window as unknown as W;
      const session = win.__nyanSession!;
      const s = session.state as unknown as {
        clock: { day: number };
        economy: { fishCoins: number };
      };
      session.update({
        ...session.state,
        clock: { ...s.clock, day: d },
        economy: { ...s.economy, fishCoins: c },
      });
      win.__nyanPrep!.refresh();
    },
    [day, coins],
  );
}

/** Native 480x270 coordinates -> real mouse click on the scaled canvas. */
export async function clickNative(page: Page, x: number, y: number): Promise<void> {
  const box = (await page.locator('canvas').boundingBox())!;
  const k = box.width / 480;
  await page.mouse.click(box.x + x * k, box.y + y * k);
}

export const shot = async (page: Page, info: TestInfo, name: string) => {
  if (info.project.name !== 'chromium') return;
  await page.waitForTimeout(150);
  await page.screenshot({ path: `docs/playable/${name}.png` });
};
