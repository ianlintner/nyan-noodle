import { describe, expect, it } from 'vitest';
import { hireStaff } from '../progression';
import { createSimState } from '../state';
import type { SimState } from '../state';
import { DAY_TICKS } from './constants';
import { makePolicy } from './policy';
import { dealMorningSpecials } from './specials';
import { startDay, step, availableActions } from './step';
import type { LiveDay, MorningChoice, Stamped } from './types';
import { isSoldOutAndClear, longestDeadAir, measureLiveDay, recordPolicyRun } from './metrics';

const SEEDS = [1, 2, 3, 42, 99, 1337, 2024, 7777] as const;
const style = 'reference' as const;

function fixture(seed: number, tier: 'cart' | 'stall'): { state: SimState; choice: MorningChoice } {
  const base = createSimState(seed, tier);
  let state = base;
  if (tier === 'stall') {
    const ready = {
      ...base,
      economy: { ...base.economy, fishCoins: 100, reputation: 1.5 },
    };
    const hired = hireStaff(ready);
    if (!hired.ok) throw new Error(hired.reason);
    state = hired.state;
  }
  const choice = {
    specialId: dealMorningSpecials(seed, state.clock.day)[0],
    weather: 'clear',
  } as const;
  return { state, choice };
}

function independentSamples(state: SimState, choice: MorningChoice): readonly number[] {
  const policy = makePolicy(style);
  let day: LiveDay = startDay(state, choice);
  const samples: number[] = [];
  for (let t = 0; t <= DAY_TICKS && day.phase !== 'closed'; t++) {
    if (t < 1000) samples.push(availableActions(day));
    day = step(state, day, policy(state, day)).day;
  }
  return samples;
}

describe('live loop measures: stylebook §4 / FUN-1..3', () => {
  it('samples availableActions immediately before each step on ticks 0..999', () => {
    for (const seed of SEEDS) {
      const { state, choice } = fixture(seed, 'cart');
      const run = recordPolicyRun(state, choice, style);
      expect(run.availablePerTick).toHaveLength(1000);
      expect(run.availablePerTick).toEqual(independentSamples(state, choice));
    }
  });

  it('counts only valid executed non-focus commands via step', () => {
    const { state, choice } = fixture(1, 'cart');
    const run = recordPolicyRun(state, choice, style);
    const focusCount = run.log.filter(
      (entry) => entry.tick < 1000 && entry.cmd.t === 'focus',
    ).length;
    expect(run.log.filter((entry) => entry.tick < 1000)).toHaveLength(36 + focusCount);

    // Invalid commands are ignored by step and must not inflate the APM count.
    const invalid: Stamped[] = [
      { tick: 0, cmd: { t: 'focus', cat: 999 } },
      { tick: 0, cmd: { t: 'ladle', broth: 'miso', hold: 750 } },
      { tick: 0, cmd: { t: 'serve' } },
      { tick: 0, cmd: { t: 'pet', cat: 999 } },
      { tick: 0, cmd: { t: 'collect', cat: 999 } },
      { tick: 0, cmd: { t: 'event', id: 'missing', action: 'clear' } },
      { tick: 0, cmd: { t: 'pep', staff: 999 } },
    ];
    const original = step(state, startDay(state, choice), []);
    expect(original.executed).toEqual([]);
    expect(measureLiveDay(state, choice, [...invalid, ...run.log]).apm).toBeCloseTo(
      measureLiveDay(state, choice, run.log).apm,
      9,
    );
  });

  it('counts a pet heart as the first reward when it precedes service (G2.6 event rule)', () => {
    const { state, choice } = fixture(1, 'cart');
    // Cat 1 is waiting at tick 31 (arrive 5 + walk-in 15 + order 10, then step);
    // a pet there emits a `heart` LiveEvent at tick 31.
    const metrics = measureLiveDay(state, choice, [{ tick: 31, cmd: { t: 'pet', cat: 1 } }]);
    expect(metrics.timeToFirstRewardTicks).toBe(31);
  });

  it.each(['cart', 'stall'] as const)(
    '%s meets APM, dead-air and first-reward targets on all 8 seeds',
    (tier) => {
      for (const seed of SEEDS) {
        const { state, choice } = fixture(seed, tier);
        const run = recordPolicyRun(state, choice, style);
        const metrics = measureLiveDay(state, choice, run.log);
        const label = `${tier} seed ${seed}`;
        expect(metrics.timeToFirstRewardTicks, label).toBeLessThanOrEqual(350);
        expect(metrics.apm, label).toBeGreaterThanOrEqual(12);
        expect(metrics.apm, label).toBeLessThanOrEqual(tier === 'stall' ? 30 : 24);
        expect(metrics.maxDeadAirTicks, label).toBeLessThanOrEqual(60);
        if (tier === 'cart') {
          // 12 bowls x 3 manual commands = 36 executed / 1.6667 min = 21.6 APM.
          // Compare by integer command count to avoid brittle float equality.
          expect(metrics.apm * (1000 / 600), label).toBeLessThanOrEqual(36 + 1e-9);
        }
      }
    },
  );

  it('excludes end-of-night idle time once the shop is sold out and clear', () => {
    // Explicit low-stock fixture: broke and empty triggers the 6-bowl pantry
    // basket instead of the tier auto-refill, so the shop sells out early.
    const base = createSimState(3, 'stall');
    const state: SimState = {
      ...base,
      stock: 0,
      economy: { ...base.economy, fishCoins: 0 },
    };
    const choice: MorningChoice = {
      specialId: dealMorningSpecials(3, state.clock.day)[0],
      weather: 'clear',
    };
    const run = recordPolicyRun(state, choice, style);
    expect(run.day.stockRemaining).toBe(0);
    expect(isSoldOutAndClear(run.day)).toBe(true);
    // Raw trailing idle after the last bowl; maxDeadAirTicks trims sold-out time.
    expect(longestDeadAir(run.availablePerTick, 0, 1000)).toBeGreaterThan(60);
    expect(measureLiveDay(state, choice, run.log).maxDeadAirTicks).toBeLessThanOrEqual(60);
  });
});
