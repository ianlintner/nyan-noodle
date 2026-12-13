import { describe, expect, it } from 'vitest';
import { createSimState } from '../state';
import type { DayReport, SimState } from '../state';
import type { Regular } from '../regulars';
import { replayDay, startDay, step } from './index';
import { replay, settle } from './settle';
import { dealMorningSpecials, SPECIAL_IDS } from './specials';
import type { Command, LiveDay, MorningChoice, Stamped } from './types';

const choice: MorningChoice = { specialId: 'extra-chashu' };
const NOODLE_STOP = { soft: 550, regular: 700, firm: 850 } as const;

interface SeenCat {
  readonly id: number;
  readonly tick: number;
  readonly recipeId: LiveDay['cats'][number]['recipeId'];
  readonly firmness: LiveDay['cats'][number]['firmness'];
  readonly toppings: readonly Command[];
}

/** Discover the waiting tick and exact order for the first `count` cats. */
function scanCats(state: SimState, n: number): readonly SeenCat[] {
  let day = startDay(state, choice);
  const seen: SeenCat[] = [];
  const waited = new Set<number>();
  for (let t = 0; t < 1250 && seen.length < n; t++) {
    const result = step(state, day, []);
    day = result.day;
    for (const cat of day.cats) {
      if (cat.state !== 'waiting' || waited.has(cat.id)) continue;
      waited.add(cat.id);
      seen.push({
        id: cat.id,
        tick: day.tick,
        recipeId: cat.recipeId,
        firmness: cat.firmness,
        toppings: cat.requiredToppings.map((id) => ({ t: 'topping', id }) as Command),
      });
    }
  }
  return seen;
}

/** Explicit stamped log: one full counter sequence per waiting cat. */
function serveLog(state: SimState, n: number): readonly Stamped[] {
  const log: Stamped[] = [];
  for (const cat of scanCats(state, n)) {
    const seq: readonly Command[] = [
      { t: 'focus', cat: cat.id },
      { t: 'ladle', broth: cat.recipeId, hold: 750 },
      { t: 'noodles', stop: NOODLE_STOP[cat.firmness] },
      ...cat.toppings,
      { t: 'serve' },
    ];
    seq.forEach((cmd, i) => log.push({ tick: cat.tick + i, cmd }));
  }
  return log.sort((a, b) => a.tick - b.tick);
}

function brokeState(): SimState {
  const base = createSimState(1, 'cart');
  return { ...base, stock: 0, economy: { ...base.economy, fishCoins: 0 } };
}

describe('morning specials', () => {
  it('rotates the three specials by a deterministic integer hash', () => {
    expect(SPECIAL_IDS).toEqual(['extra-chashu', 'cozy-broth', 'regulars-night']);
    for (const [seed, day] of [
      [1, 1],
      [7, 12],
      [123456, 30],
    ]) {
      const [a, b, c] = dealMorningSpecials(seed, day);
      expect(new Set([a, b, c]).size).toBe(3);
      const h = (Math.imul(seed, 0x9e3779b1) + Math.imul(day, 0x85ebca6b)) >>> 0;
      expect([a, b, c]).toEqual([
        SPECIAL_IDS[h % 3],
        SPECIAL_IDS[(h + 1) % 3],
        SPECIAL_IDS[(h + 2) % 3],
      ]);
    }
    expect(dealMorningSpecials(1, 1)).toEqual(dealMorningSpecials(1, 1));
  });
});

describe('settle and replay', () => {
  const state = brokeState();
  const log = serveLog(state, 6);

  it('opens via Obaa-nyan basket and serves all six bowls at a profit', () => {
    expect(startDay(state, choice).stockRemaining).toBe(6);
    const { day, report, state: settled } = replay(state, choice, log);
    expect(day.pantryBasketUsed).toBe(1);
    expect(day.tally.served).toBe(6);
    expect(day.stockRemaining).toBe(0);
    expect(report.customersServed).toBe(6);
    expect(report.customersLost).toBe(0);
    expect(report.revenue).toBeGreaterThan(0);
    expect(day.tally.tips).toBeGreaterThan(0);
    expect(report.profit).toBeGreaterThan(0);
    expect(settled.economy.fishCoins).toBeGreaterThan(state.economy.fishCoins);
    expect(settled.pantryDay).toBe(state.clock.day);
  });

  it('populates all 15 DayReport fields from the live tally', () => {
    const { day, report } = replay(state, choice, log);
    const fields = [
      'day',
      'customersServed',
      'customersLost',
      'revenue',
      'tips',
      'costs',
      'profit',
      'complaints',
      'complaintKinds',
      'reputation',
      'reputationDelta',
      'unlocks',
      'stockLeft',
      'perfectBowls',
      'goalsCompleted',
    ] as const satisfies readonly (keyof DayReport)[];
    expect(fields.length).toBe(15);
    for (const field of fields) expect(report[field]).toBeDefined();
    expect(report.day).toBe(state.clock.day);
    expect(report.tips).toBe(day.tally.tips);
    expect(report.revenue).toBe(day.tally.coins);
    expect(report.complaints).toBe(0);
    expect(report.complaintKinds).toEqual({
      queue: 0,
      'sold-out': 0,
      'too-slow': 0,
      pricey: 0,
    });
    expect(report.stockLeft).toBe(day.stockRemaining);
    expect(report.perfectBowls).toBe(day.tally.perfects);
    expect(report.reputationDelta).toBeGreaterThanOrEqual(0);
    expect(report.costs).toBe(0);
    expect(report.profit).toBe(report.revenue + report.tips);
  });

  it('returns a stable hash matching replayDay for the same log', () => {
    const full = replay(state, choice, log);
    const inDay = replayDay(state, choice, log);
    expect(full.hash).toBe(inDay.hash);
    expect(full.day).toEqual(inDay.day);
  });

  it('never mutates SimState during step or settle', () => {
    const before = JSON.stringify(state);
    const { day } = replayDay(state, choice, log);
    expect(JSON.stringify(state)).toBe(before);
    const dayBefore = JSON.stringify(day);
    const settled = settle(state, day);
    expect(JSON.stringify(state)).toBe(before);
    expect(JSON.stringify(day)).toBe(dayBefore);
    expect(settled.state).not.toBe(state);
  });

  it('dedups returning regulars and creates newcomers on settle', () => {
    const regular: Regular = {
      id: 7,
      name: 'Mochi',
      coat: 'tabby',
      breed: 'calico',
      trait: 'picky',
      favoriteRecipe: 'shoyu',
      visits: 1,
      affection: 1,
      lastSeenDay: 1,
    };
    const base = { ...brokeState(), regulars: [regular] };
    const day: LiveDay = {
      ...startDay(base, choice),
      tally: {
        served: 2,
        coins: 20,
        tips: 4,
        hearts: 4,
        perfects: 1,
        missed: 0,
        repMilli: 50,
        warmBowls: 0,
        tastyBowls: 1,
      },
      cats: [
        {
          id: 1,
          seat: null,
          state: 'leaving',
          stateSinceTick: 1250,
          waitTicks: 1,
          petCooldownTicks: 0,
          recipeId: 'shoyu',
          firmness: 'soft',
          requiredToppings: [],
          pendingTip: 0,
          served: true,
          regularIndex: 0,
        },
        {
          id: 2,
          seat: null,
          state: 'leaving',
          stateSinceTick: 1250,
          waitTicks: 1,
          petCooldownTicks: 0,
          recipeId: 'miso',
          firmness: 'soft',
          requiredToppings: [],
          pendingTip: 0,
          served: true,
          regularIndex: 0,
        },
        {
          id: 3,
          seat: null,
          state: 'leaving',
          stateSinceTick: 1250,
          waitTicks: 1,
          petCooldownTicks: 0,
          recipeId: 'shoyu',
          firmness: 'soft',
          requiredToppings: [],
          pendingTip: 0,
          served: true,
          regularIndex: null,
        },
      ],
    };
    const { state: after, report } = settle(base, day);
    expect(after.regulars.length).toBe(2);
    const upd = after.regulars.find((r) => r.id === 7);
    expect(upd?.visits).toBe(2);
    expect(upd?.affection).toBe(2);
    expect(upd?.lastSeenDay).toBe(base.clock.day);
    expect(after.regulars.map((r) => r.id)).toEqual([7, 8]);
    expect(after.regulars[1]?.favoriteRecipe).toBe('shoyu');
    expect(after.clock.day).toBe(base.clock.day + 1);
    expect(after.stock).toBe(day.stockRemaining);
    expect(after.stockSpent).toBe(0);
    expect(after.goals.bowlsServed).toBe(2);
    expect(report.customersServed).toBe(2);
    expect(report.reputation).toBeCloseTo(0.05, 8);
  });

  it('pins lost-customer complaint accounting from the settle contract (G2.3)', () => {
    // The card pins `complaints: 0` and all-zero complaintKinds even when cats are lost;
    // missed cats are reported through customersLost only. No classic complaint path runs.
    const { day, report, state: settled } = replay(state, choice, []);
    expect(day.tally.missed).toBeGreaterThan(0);
    expect(day.tally.served).toBe(0);
    expect(report.customersLost).toBe(day.tally.missed);
    expect(report.complaints).toBe(0);
    expect(report.complaintKinds).toEqual({
      queue: 0,
      'sold-out': 0,
      'too-slow': 0,
      pricey: 0,
    });
    expect(report.revenue).toBe(0);
    expect(settled.economy.fishCoins).toBe(state.economy.fishCoins);
  });

  it('pins goal reward coins in the saved state, not in report revenue', () => {
    // Spec: fishCoins/lifetimeEarned/revenueHistory use revenue+tips before evaluateGoals;
    // the saved state then includes goal coins through `...goals.state`.
    const base = createSimState(1, 'cart');
    const day: LiveDay = {
      ...startDay(base, choice),
      tally: {
        served: 6,
        coins: 30,
        tips: 0,
        hearts: 6,
        perfects: 0,
        missed: 0,
        repMilli: 0,
        warmBowls: 6,
        tastyBowls: 0,
      },
    };
    const { report, state: settled } = settle(base, day);
    const reward = report.goalsCompleted.find((g) => g.id === 'cart-served');
    expect(reward?.coins).toBe(5);
    expect(report.revenue).toBe(30);
    expect(report.profit).toBe(30);
    expect(settled.revenueHistory.at(-1)).toBe(30);
    expect(settled.economy.fishCoins).toBe(base.economy.fishCoins + 30 + 5);
    expect(settled.economy.lifetimeEarned).toBe(base.economy.lifetimeEarned + 30 + 5);
  });

  it('keeps the caller-selected special; dealing is a pure helper in G2.3', () => {
    // startDay setup landed in G2.1 and takes MorningChoice; replay must not override it,
    // otherwise replayDay hashes from earlier tickets would change.
    for (const specialId of SPECIAL_IDS) {
      const { day } = replay(state, { specialId }, []);
      expect(day.special).toBe(specialId);
    }
  });
});
