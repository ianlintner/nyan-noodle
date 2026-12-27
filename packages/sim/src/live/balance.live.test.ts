import { afterAll, describe, expect, it } from 'vitest';
import { runLiveSimulation } from './policy';
import type { PolicyStyle } from './policy';

const SEEDS = [1, 2, 3, 42, 99, 1337, 2024, 7777] as const;
const suiteStart = performance.now();

afterAll(() => {
  // Simulating 720 days takes a few seconds of CPU; the budget catches pathological
  // regressions without failing a loaded host (CI finishes in ~3s).
  expect(performance.now() - suiteStart).toBeLessThan(20_000);
});

describe('live balance: scripted policies across 720 simulated days', () => {
  it.each(['chill', 'reference', 'master'] as const)(
    '%s never fails a bowl, loses reputation or blocks service',
    (style: PolicyStyle) => {
      for (const seed of SEEDS) {
        const run = runLiveSimulation(seed, 30, style);
        expect(run.reports).toHaveLength(30);
        expect(run.history).toHaveLength(30);
        expect(run.failedBowls, `seed ${seed} failed bowls`).toBe(0);
        expect(run.minRepDelta, `seed ${seed} rep delta`).toBeGreaterThanOrEqual(0);
        expect(run.brokeBlockedDays, `seed ${seed} blocked days`).toBe(0);
      }
    },
    30_000,
  );

  it('reference reaches Stall on days 2-4 for every seed and stays solvent', () => {
    for (const seed of SEEDS) {
      const run = runLiveSimulation(seed, 30, 'reference');
      const firstServiceDay = run.history.findIndex((s) => s.tierId === 'stall') + 1;
      expect(firstServiceDay, `seed ${seed} first Stall day`).toBeGreaterThanOrEqual(2);
      expect(firstServiceDay, `seed ${seed} first Stall day`).toBeLessThanOrEqual(4);
      expect(run.finalState.economy.fishCoins, `seed ${seed} coins`).toBeGreaterThan(0);
    }
  }, 30_000);
});
