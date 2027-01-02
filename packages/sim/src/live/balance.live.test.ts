import { afterAll, describe, expect, it } from 'vitest';
import { runLiveSimulation } from './policy';
import type { LiveSimSummary, PolicyStyle } from './policy';
import type { ShopTierId } from '../state';

const SEEDS = [1, 2, 3, 42, 99, 1337, 2024, 7777] as const;
const TIERS = [
  'cart',
  'stall',
  'small-shop',
  'ramen-bar',
  'grand-hall',
] as const satisfies readonly ShopTierId[];
const suiteStart = performance.now();

afterAll(() => {
  expect(performance.now() - suiteStart).toBeLessThan(10_000);
});

const cache = new Map<string, LiveSimSummary>();
const sim = (seed: number, style: PolicyStyle): LiveSimSummary => {
  const key = `${seed}:${style}`;
  let run = cache.get(key);
  if (!run) {
    run = runLiveSimulation(seed, 30, style);
    cache.set(key, run);
  }
  return run;
};

const firstServiceDay = (run: LiveSimSummary, tier: ShopTierId): number =>
  run.history.findIndex((s) => s.tierId === tier) + 1;

const firstFiveStarReportDay = (run: LiveSimSummary): number =>
  run.reports.findIndex((r) => r.reputation >= 5) + 1;

const meanTakings = (run: LiveSimSummary, tier: ShopTierId): number => {
  const values = run.history
    .map((s, i) => ({
      tierId: s.tierId,
      takings: (run.reports[i]?.revenue ?? 0) + (run.reports[i]?.tips ?? 0),
    }))
    .filter((entry) => entry.tierId === tier)
    .map((entry) => entry.takings);
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
};

describe('live balance: five-shop curve under three play styles', () => {
  it.each(['chill', 'reference', 'master'] as const)(
    '%s never fails a bowl, loses reputation or blocks service',
    (style: PolicyStyle) => {
      for (const seed of SEEDS) {
        const run = sim(seed, style);
        expect(run.reports).toHaveLength(30);
        expect(run.history).toHaveLength(30);
        expect(run.failedBowls, `seed ${seed} failed bowls`).toBe(0);
        expect(run.minRepDelta, `seed ${seed} rep delta`).toBeGreaterThanOrEqual(0);
        expect(run.brokeBlockedDays, `seed ${seed} blocked days`).toBe(0);
        if (style === 'master') {
          expect(run.finalState.economy.fishCoins, `seed ${seed} balance`).toBeGreaterThanOrEqual(
            0,
          );
        }
      }
    },
    30_000,
  );

  it('reference hits every tier window with >=1.3x takings steps and 5 stars >= day 20', () => {
    const windows: Record<string, readonly [number, number]> = {
      stall: [2, 4],
      'small-shop': [6, 8],
      'ramen-bar': [12, 15],
      'grand-hall': [20, 25],
    };
    for (const seed of SEEDS) {
      const run = sim(seed, 'reference');
      for (const [tier, [lo, hi]] of Object.entries(windows)) {
        const day = firstServiceDay(run, tier as ShopTierId);
        expect(day, `seed ${seed} first ${tier} day`).toBeGreaterThanOrEqual(lo);
        expect(day, `seed ${seed} first ${tier} day`).toBeLessThanOrEqual(hi);
      }
      const fiveStar = firstFiveStarReportDay(run);
      expect(fiveStar, `seed ${seed} first five-star day`).toBeGreaterThanOrEqual(20);
      for (let i = 1; i < TIERS.length; i++) {
        const prev = meanTakings(run, TIERS[i - 1]!);
        const next = meanTakings(run, TIERS[i]!);
        expect(next, `seed ${seed} takings ${TIERS[i - 1]} -> ${TIERS[i]}`).toBeGreaterThanOrEqual(
          1.3 * prev,
        );
      }
      console.log(
        `seed=${seed} firstServiceDay=${TIERS.map((t) => `${t}:${firstServiceDay(run, t)}`).join(' ')} ` +
          `firstFiveStarReportDay=${fiveStar} meanTakings=${TIERS.map((t) => `${t}:${meanTakings(run, t).toFixed(1)}`).join(' ')}`,
      );
    }
  }, 30_000);

  it('master reaches grand-hall within or ahead of reference', () => {
    for (const seed of SEEDS) {
      const master = sim(seed, 'master');
      const reference = sim(seed, 'reference');
      expect(
        firstServiceDay(master, 'grand-hall'),
        `seed ${seed} master grand-hall`,
      ).toBeLessThanOrEqual(firstServiceDay(reference, 'grand-hall'));
      expect(firstServiceDay(master, 'grand-hall')).toBeGreaterThan(0);
    }
  }, 30_000);

  it('chill stays solvent and never deadlocks', () => {
    for (const seed of SEEDS) {
      const run = sim(seed, 'chill');
      expect(run.finalState.economy.fishCoins).toBeGreaterThanOrEqual(0);
      expect(run.reports.every((r) => r.reputation >= 0)).toBe(true);
    }
  }, 30_000);
});
