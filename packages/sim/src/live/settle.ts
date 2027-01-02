import { MAX_REPUTATION } from '../economy';
import { evaluateGoals } from '../goals';
import { nextPrepClock } from '../day';
import { starUnlocks } from '../progression';
import { generateName, registerVisit } from '../regulars';
import type { Regular } from '../regulars';
import { breedTrait, randomBreed } from '../breeds';
import { COAT_IDS } from '../customers';
import { createRng } from '../rng';
import { dailyWages } from '../staff';
import type { DayReport, SimState } from '../state';
import { DAY_TICKS } from './constants';
import { hashLiveDay, replayDay, startDay, step } from './step';
import type { LiveDay, MorningChoice, Stamped } from './types';

export interface SettleResult {
  readonly state: SimState;
  readonly report: DayReport;
}

/** Commit a finished LiveDay into a new SimState; the inputs are never mutated. */
export function settle(state: SimState, day: LiveDay): SettleResult {
  const wages = dailyWages(state.staff);
  const revenue = day.tally.coins;
  const tips = day.tally.tips;
  const costs = wages + state.stockSpent;
  const profit = revenue + tips - costs;
  const before = state.economy.reputation;
  const raw = day.tally.repMilli / 1000;
  const band =
    before < 1.5
      ? { factor: 0.9, cap: 0.35 }
      : before < 2.5
        ? { factor: 0.5, cap: 0.3 }
        : before < 3.5
          ? { factor: 0.35, cap: 0.25 }
          : { factor: 0.15, cap: 0.15 };
  const scaled =
    day.tally.repMilli > 0
      ? Math.max(0.01, Math.min(band.cap, Math.round(raw * band.factor * 100) / 100))
      : 0;
  const repAfter = Math.min(MAX_REPUTATION, Math.round((before + scaled) * 100) / 100);

  // Returning regulars are deduplicated per regularIndex: at most one visit each per day.
  const regulars: Regular[] = state.regulars.map((r) => ({ ...r }));
  const seen = new Set<number>();
  for (const cat of day.cats) {
    if (!cat.served || cat.regularIndex === null || seen.has(cat.regularIndex)) continue;
    seen.add(cat.regularIndex);
    const existing = regulars[cat.regularIndex];
    if (existing) regulars[cat.regularIndex] = registerVisit(existing, state.clock.day);
  }
  let nextRegularId = regulars.reduce((m, r) => Math.max(m, r.id), -1) + 1;
  const rng = createRng(day.rng.persona);
  for (const cat of day.cats) {
    if (!cat.served || cat.regularIndex !== null) continue;
    const breed = randomBreed(rng);
    regulars.push({
      id: nextRegularId++,
      name: generateName(rng),
      coat: rng.pick(COAT_IDS),
      breed,
      trait: breedTrait(breed),
      favoriteRecipe: cat.recipeId,
      visits: 1,
      affection: 1,
      lastSeenDay: state.clock.day,
    });
  }
  regulars.sort((a, b) => a.id - b.id);

  const next: SimState = {
    ...state,
    economy: {
      fishCoins: Math.max(0, state.economy.fishCoins + revenue + tips - wages),
      lifetimeEarned: state.economy.lifetimeEarned + revenue + tips,
      reputation: repAfter,
    },
    stock: day.stockRemaining,
    stockSpent: 0,
    regulars,
    activeOrders: [],
    clock: nextPrepClock(state.clock),
    revenueHistory: [...state.revenueHistory, revenue + tips],
    pantryDay: day.pantryBasketUsed ? state.clock.day : state.pantryDay,
  };
  const goals = evaluateGoals(next, { served: day.tally.served, perfectBowls: day.tally.perfects });
  const finalReputation = goals.state.economy.reputation;
  const report: DayReport = {
    day: state.clock.day,
    customersServed: day.tally.served,
    customersLost: day.tally.missed,
    revenue,
    tips,
    costs,
    profit,
    complaints: 0,
    complaintKinds: { queue: 0, 'sold-out': 0, 'too-slow': 0, pricey: 0 },
    reputation: finalReputation,
    reputationDelta: Math.round((finalReputation - before) * 100) / 100,
    unlocks: starUnlocks(before, finalReputation, state),
    stockLeft: day.stockRemaining,
    perfectBowls: day.tally.perfects,
    goalsCompleted: goals.completions,
  };
  return { state: { ...goals.state, lastReport: report }, report };
}

export interface ReplayResult extends SettleResult {
  readonly day: LiveDay;
  readonly hash: string;
}

/** Full day: replay the stamped command log, then settle the finished day. */
export function replay(
  state: SimState,
  choice: MorningChoice,
  log: readonly Stamped[],
): ReplayResult {
  let day = startDay(state, choice);
  for (let t = 0; t <= DAY_TICKS && day.phase !== 'closed'; t++) {
    const cmds = log.filter((entry) => entry.tick === t).map((entry) => entry.cmd);
    day = step(state, day, cmds).day;
  }
  const settled = settle(state, day);
  return { ...settled, day, hash: hashLiveDay(day) };
}

export { replayDay, hashLiveDay };
