import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { bypassCoach } from './coachBypass';

interface PrepState {
  stock: number;
  priceAdjust: Record<string, number>;
  economy: { fishCoins: number };
  clock: { day: number };
}

interface SaveFlags {
  savePending: boolean;
  saveFailed: boolean;
  saveAttempts: number;
}

/** What one prep action returned synchronously, before any storage write settled. */
interface ActionResult {
  pendingRightAfter: boolean;
  snapshot: PrepState;
}

interface W {
  __nyan?: { registry: { get(k: string): unknown } };
  __nyanTitle?: {
    newGame(): void;
    continueGame(): Promise<void>;
  };
  __nyanPrep?: {
    state(): PrepState;
    message(): string;
    buy(n: number): void;
    price(id: string, d: number): void;
  };
  __nyanSession?: SaveFlags;
}

const ready = (page: Page, key: string) =>
  page.waitForFunction(
    (k) => (window as unknown as W).__nyan?.registry.get(k as string) === true,
    key,
  );

const snapshot = (page: Page): Promise<PrepState> =>
  page.evaluate(() => (window as unknown as W).__nyanPrep!.state());

const flags = (page: Page): Promise<SaveFlags> =>
  page.evaluate(() => {
    const s = (window as unknown as W).__nyanSession!;
    return { savePending: s.savePending, saveFailed: s.saveFailed, saveAttempts: s.saveAttempts };
  });

/** Resolves once the newest save attempt has settled (committed or failed). */
const saveSettled = (page: Page) =>
  page.waitForFunction(() => (window as unknown as W).__nyanSession!.savePending === false);

/**
 * Buy 5 bowls and raise the shoyu price by one step, recording the save state at the exact
 * moment the action returned - before the async write can have settled.
 */
async function buyAndPrice(page: Page): Promise<ActionResult> {
  const before = await snapshot(page);
  const result = await page.evaluate(() => {
    const w = window as unknown as W;
    const s = w.__nyanSession!;
    w.__nyanPrep!.buy(5);
    w.__nyanPrep!.price('shoyu', 1);
    return {
      pendingRightAfter: s.savePending,
      snapshot: JSON.parse(JSON.stringify(w.__nyanPrep!.state())) as PrepState,
    };
  });
  expect(result.pendingRightAfter).toBe(true);
  expect(result.snapshot.stock).toBeGreaterThan(before.stock);
  expect(result.snapshot.economy.fishCoins).toBeLessThan(before.economy.fishCoins);
  expect(result.snapshot.priceAdjust.shoyu).toBe((before.priceAdjust.shoyu ?? 0) + 1);
  return result;
}

/**
 * Hold every save write so it stays in flight, by making the session's store never settle.
 * (Stalling a single backend is not enough: SaveStore falls back to the next one.)
 */
async function stallSaves(page: Page): Promise<void> {
  await page.evaluate(() => {
    const s = (window as unknown as { __nyanSession: { store: { write(): Promise<void> } } })
      .__nyanSession;
    s.store.write = () => new Promise<void>(() => undefined);
  });
}

test('prep shopping persists across a reload before opening the shop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await bypassCoach(page);
  await page.goto('/');
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await ready(page, 'prepReady');

  const { snapshot: expected } = await buyAndPrice(page);
  await saveSettled(page);
  expect((await flags(page)).saveFailed).toBe(false);

  // Reload immediately after the commit settles: no fixed sleep.
  await page.reload();
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.continueGame());
  await ready(page, 'prepReady');

  const after = await snapshot(page);
  expect(after.economy.fishCoins).toBe(expected.economy.fishCoins);
  expect(after.stock).toBe(expected.stock);
  expect(after.priceAdjust.shoyu).toBe(expected.priceAdjust.shoyu);
  expect(errors).toEqual([]);
});

test('a reload mid-write keeps the previous save and the next prep action saves again', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await bypassCoach(page);
  await page.goto('/');
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await ready(page, 'prepReady');
  await saveSettled(page);
  const durable = await snapshot(page);

  await stallSaves(page);
  const pending = await buyAndPrice(page);
  expect((await flags(page)).savePending).toBe(true);

  await page.reload();
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.continueGame());
  await ready(page, 'prepReady');
  // The write never committed, so Continue restores the state that was durable before it.
  const after = await snapshot(page);
  expect(after).toEqual(durable);
  expect(after.stock).toBeLessThan(pending.snapshot.stock);

  // The session still works: a new prep action saves and survives another reload.
  const next = await buyAndPrice(page);
  await saveSettled(page);
  await page.reload();
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.continueGame());
  await ready(page, 'prepReady');
  expect(await snapshot(page)).toEqual(next.snapshot);
  expect(errors).toEqual([]);
});

test('a prep action whose save fails is reported and the next reload keeps the last saved state', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await bypassCoach(page);
  await page.goto('/');
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await ready(page, 'prepReady');
  await saveSettled(page);
  const durable = await snapshot(page);

  // Make storage reject every write, then act: the state is shown but not marked durable.
  await page.evaluate(() => {
    const s = (window as unknown as { __nyanSession: { store: { write(): Promise<void> } } })
      .__nyanSession;
    s.store.write = () => Promise.reject(new Error('disk refused'));
  });
  const failed = await buyAndPrice(page);
  await saveSettled(page);
  const after = await flags(page);
  expect(after.saveFailed).toBe(true);
  expect(await page.evaluate(() => (window as unknown as W).__nyanPrep!.message())).toContain(
    'Could not save',
  );

  // Nothing was written, so a reload returns to the last durable state; the refused change
  // is gone with the coins it would have spent.
  await page.reload();
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.continueGame());
  await ready(page, 'prepReady');
  const restored = await snapshot(page);
  expect(restored).toEqual(durable);
  expect(restored.stock).toBeLessThan(failed.snapshot.stock);
  expect(errors).toEqual([]);
});

test('malformed debug inputs are refused and never reach the save', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await bypassCoach(page);
  await page.goto('/');
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await ready(page, 'prepReady');
  await saveSettled(page);
  const before = await snapshot(page);
  const attempts = (await flags(page)).saveAttempts;

  await page.evaluate(() => {
    const prep = (window as unknown as W).__nyanPrep!;
    prep.buy(Number.NaN);
    prep.price('shoyu', Number.NaN);
  });
  // Refused actions change nothing, queue no save, and show the generic refusal line.
  expect(await snapshot(page)).toEqual(before);
  expect((await flags(page)).saveAttempts).toBe(attempts);
  expect(await page.evaluate(() => (window as unknown as W).__nyanPrep!.message())).toBe(
    'Cannot do that',
  );

  // The save still loads cleanly: Continue after a reload works.
  await page.reload();
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.continueGame());
  await ready(page, 'prepReady');
  expect(await snapshot(page)).toEqual(before);
  expect(errors).toEqual([]);
});
