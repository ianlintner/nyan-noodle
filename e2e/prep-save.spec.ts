import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { bypassCoach } from './coachBypass';

interface PrepState {
  stock: number;
  priceAdjust: Record<string, number>;
  economy: { fishCoins: number };
  clock: { day: number };
}

interface W {
  __nyan?: { registry: { get(k: string): unknown } };
  __nyanTitle?: {
    newGame(): void;
    continueGame(): Promise<void>;
  };
  __nyanPrep?: {
    state(): PrepState;
    buy(n: number): void;
    price(id: string, d: number): void;
  };
}

const ready = (page: Page, key: string) =>
  page.waitForFunction(
    (k) => (window as unknown as W).__nyan?.registry.get(k as string) === true,
    key,
  );

const snapshot = (page: Page): Promise<PrepState> =>
  page.evaluate(() => (window as unknown as W).__nyanPrep!.state());

test('prep shopping persists across a reload before opening the shop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await bypassCoach(page);
  await page.goto('/');
  await ready(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await ready(page, 'prepReady');

  const before = await snapshot(page);
  // Real prep actions: buy bowls and change a price.
  await page.evaluate(() => {
    const prep = (window as unknown as W).__nyanPrep!;
    prep.buy(5);
    prep.price('shoyu', 1);
  });
  const expected = await snapshot(page);
  expect(expected.stock).toBeGreaterThan(before.stock);
  expect(expected.economy.fishCoins).toBeLessThan(before.economy.fishCoins);
  expect(expected.priceAdjust.shoyu).toBe((before.priceAdjust.shoyu ?? 0) + 1);

  // Give the async save a chance to land in IndexedDB, then reload and Continue.
  await page.waitForTimeout(250);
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
