import { AUTOPILOT_RESERVE } from '../balance';
import { upgradeInfo, upgradeTier } from '../build';
import type { BuildResult } from '../build';
import { furnishToCapacity } from '../furnish';
import {
  RECIPE_UNLOCKS,
  STAFF_HIRE_COST,
  STAFF_LEVEL_MAX,
  buyEquipment,
  hireStaff,
  levelStaff,
  masteryCost,
  trainMastery,
  unlockRecipe,
} from '../progression';
import type { ActionResult } from '../progression';
import type { EquipmentId, SimState } from '../state';
import { createSimState } from '../state';
import type { DayReport } from '../state';
import { DAY_TICKS } from './constants';
import { isGoldRimOrder } from './stations';
import { dealMorningSpecials } from './specials';
import { settle } from './settle';
import { startDay, step } from './step';
import type { CatVisit, Command, LiveDay } from './types';

export type PolicyStyle = 'chill' | 'reference' | 'master';
export type Policy = (state: SimState, day: LiveDay) => readonly Command[];

export interface LiveSimSummary {
  readonly finalState: SimState;
  readonly reports: readonly DayReport[];
  readonly history: readonly SimState[];
  readonly failedBowls: number;
  readonly minRepDelta: number;
  readonly brokeBlockedDays: number;
}

const BROTH_HOLD = 750;
const CHILL_HOLD = 300;
const CHILL_STOP = 350;
const FIRM_STOP: Readonly<Record<CatVisit['firmness'], number>> = {
  soft: 550,
  regular: 700,
  firm: 850,
};
const EQUIPMENT_ORDER: readonly EquipmentId[] = ['knives', 'burner', 'signboard'];
const EQUIPMENT_COSTS: Readonly<Record<EquipmentId, readonly number[]>> = {
  knives: [50, 120, 240],
  burner: [70, 150, 300],
  signboard: [90, 200, 380],
};

function oldestWaiting(day: LiveDay): CatVisit | undefined {
  return day.cats.find((c) => c.state === 'waiting' && !c.served);
}

function focused(day: LiveDay): CatVisit | undefined {
  return day.cats.find((c) => c.id === day.counter.focusCatId);
}

type CookRole = 'broth' | 'noodles' | 'toppings';
function staffed(day: LiveDay, role: CookRole): boolean {
  return day.stations.some((s) => s.role === role && s.level >= 1);
}

/**
 * Next legal player command for a focused cat. Covered cooking steps are left
 * to the hired station (never override an armed timer); a completed bowl still
 * gets an explicit `serve` when manual serving is enabled.
 */
function nextCook(
  day: LiveDay,
  stop: (cat: CatVisit) => number,
  hold: number,
  opts: { chill?: boolean; goldRim?: boolean } = {},
): Command | null {
  const cat = focused(day);
  if (!cat || cat.state !== 'waiting' || cat.served) return null;
  const counter = day.counter;
  const gold = opts.goldRim === true;
  const missing = cat.requiredToppings.find((id) => !counter.toppingsAdded.includes(id));
  if (counter.broth !== null && counter.noodleScore !== null && missing === undefined) {
    return counter.manualServe ? { t: 'serve' } : null;
  }
  if (counter.broth === null) {
    if (!gold && staffed(day, 'broth')) return null;
    return { t: 'ladle', broth: cat.recipeId, hold };
  }
  if (counter.broth !== cat.recipeId) return null;
  if (counter.noodleScore === null) {
    if (!gold && staffed(day, 'noodles')) return null;
    return { t: 'noodles', stop: stop(cat) };
  }
  // Chill adds only the first topping when Mochi is not on staff, then serves
  // the two-topping bowl with what it has on the next reaction tick.
  if (opts.chill && !staffed(day, 'toppings')) {
    if (counter.toppingsAdded.length === 0) {
      const first = cat.requiredToppings[0];
      if (first !== undefined) return { t: 'topping', id: first };
    }
    if (cat.requiredToppings.length > 1 && counter.toppingsAdded.length >= 1) {
      return { t: 'serve' };
    }
  }
  if (missing !== undefined) {
    if (!gold && staffed(day, 'toppings')) return null;
    return { t: 'topping', id: missing };
  }
  return null;
}

/**
 * `chill`: every 15 ticks, one cooking command only. Broth hold 300 / noodle stop 350
 * yields a Warm bowl but never a failed one (C1 clamps quality to >= 60). Only the first
 * topping is added when Mochi is not hired; two-topping bowls are served with what they have.
 */
function chillPolicy(): Policy {
  return (_state, day) => {
    if (day.tick % 15 !== 0) return [];
    const hasStaff = day.stations.some((s) => s.level >= 1);
    const focus = focused(day);
    const goldRimWaiting = day.cats.find(
      (c) => c.state === 'waiting' && !c.served && isGoldRimOrder(c, hasStaff),
    );
    if (
      goldRimWaiting &&
      day.counter.focusCatId !== goldRimWaiting.id &&
      ((goldRimWaiting.waitTicks ?? 0) >= 40 ||
        (day.counter.broth === null && day.counter.noodleScore === null))
    ) {
      return [{ t: 'focus', cat: goldRimWaiting.id }];
    }
    const goldRim = focus?.state === 'waiting' && !focus.served && isGoldRimOrder(focus, hasStaff);
    const cooking = nextCook(day, () => CHILL_STOP, CHILL_HOLD, {
      chill: true,
      goldRim,
    });
    if (cooking) return [cooking];
    if (hasStaff && !goldRim && day.counter.focusCatId === null) {
      const waiting = oldestWaiting(day);
      if (waiting) return [{ t: 'focus', cat: waiting.id }];
    }
    if (!hasStaff && day.counter.broth === null && day.counter.focusCatId === null) {
      const waiting = oldestWaiting(day);
      if (waiting) return [{ t: 'focus', cat: waiting.id }];
    }
    return [];
  };
}

/**
 * `reference`: every 4 ticks, priority event clear > pet (waitTicks > 120) > cook;
 * it skips collect and pep (tips auto-collect on leaving). Momo's index-0 broth station
 * ladles at Stall+, so reference focuses to start a bowl but never overrides her ladle.
 * `master`: every tick, strict priority collect > event > pep > pet > cook.
 */
function advancedPolicy(style: 'reference' | 'master'): Policy {
  return (_state, day) => {
    const reference = style === 'reference';
    if (day.tick % (reference ? 4 : 1) !== 0) return [];

    if (!reference) {
      const tip = day.cats.find((c) => c.pendingTip > 0);
      if (tip) return [{ t: 'collect', cat: tip.id }];
    }
    const event = day.events.find((e) => !e.resolved);
    if (event) return [{ t: 'event', id: event.id, action: 'clear' }];

    const waiting = oldestWaiting(day);
    const goldRimWaiting = day.cats.find(
      (c) =>
        c.state === 'waiting' &&
        !c.served &&
        isGoldRimOrder(
          c,
          day.stations.some((s) => s.level >= 1),
        ),
    );
    if (!reference && waiting) {
      // Pep boosts every staffed station, not just Momo's broth timer.
      const station = day.stations.find(
        (s) => s.level >= 1 && s.role !== 'floor' && day.tick >= s.pepCooldownUntilTick,
      );
      if (station) return [{ t: 'pep', staff: station.staffId }];
      const needy = day.cats.find((c) => c.state === 'waiting' && c.petCooldownTicks === 0);
      if (needy) return [{ t: 'pet', cat: needy.id }];
    }
    if (reference) {
      const needy = day.cats.find(
        (c) => c.state === 'waiting' && c.waitTicks > 120 && c.petCooldownTicks === 0,
      );
      if (needy) return [{ t: 'pet', cat: needy.id }];
    }

    const hasStaff = day.stations.some((s) => s.level >= 1);
    const focus = focused(day);
    const goldRim =
      focus !== undefined &&
      focus.state === 'waiting' &&
      !focus.served &&
      isGoldRimOrder(focus, hasStaff);
    // Priority bowls are always hand-crafted by the player, even in a fully
    // staffed kitchen: staff skip them so the 95-100 quality craft stays possible.
    if (
      goldRimWaiting &&
      day.counter.focusCatId !== goldRimWaiting.id &&
      ((goldRimWaiting.waitTicks ?? 0) >= 40 ||
        (day.counter.broth === null && day.counter.noodleScore === null))
    ) {
      return [{ t: 'focus', cat: goldRimWaiting.id }];
    }
    // Stations own the routine cooking steps they cover; the player only
    // hand-crafts gold-rim bowls and serves bowls when manual serving is on.
    const stop = (cat: CatVisit): number => FIRM_STOP[cat.firmness];
    const cooking = nextCook(day, stop, BROTH_HOLD, { goldRim });
    if (cooking) return [cooking];
    if (day.counter.focusCatId === null && waiting) return [{ t: 'focus', cat: waiting.id }];
    return [];
  };
}

export function makePolicy(style: PolicyStyle): Policy {
  return style === 'chill' ? chillPolicy() : advancedPolicy(style);
}

/** Apply an ActionResult/BuildResult only when it succeeded. */
function next<T>(s: SimState, result: ActionResult | BuildResult<T>): SimState {
  return result.ok ? result.state : s;
}

function equipmentCost(id: EquipmentId, s: SimState): number {
  return EQUIPMENT_COSTS[id][s.equipment[id]] ?? Number.POSITIVE_INFINITY;
}

/** Every evening spend leaves the reserve intact for tomorrow's stock. */
function canSpend(s: SimState, reserve: number, cost: number): boolean {
  return Number.isFinite(cost) && s.economy.fishCoins - reserve >= cost;
}

function spendSequence(start: SimState, reserve: number): SimState {
  let s = start;
  const up = upgradeInfo(s);
  if (up && s.economy.fishCoins - reserve >= up.cost && s.economy.reputation >= up.reputation) {
    s = next(s, upgradeTier(s));
  }
  s = furnishToCapacity(s, Math.max(0, s.economy.fishCoins - reserve));
  // Hire as many staff as the star gates and reserve allow, then level the
  // first non-maxed member (cheapest next level first is roster order).
  while (canSpend(s, reserve, STAFF_HIRE_COST)) {
    const hired = next(s, hireStaff(s));
    if (hired === s) break;
    s = hired;
  }
  for (const member of s.staff.roster) {
    if (member.level >= STAFF_LEVEL_MAX) continue;
    const leveled = next(s, levelStaff(s, member.id));
    if (leveled !== s) {
      s = leveled;
      break;
    }
  }
  // First locked recipe, then first affordable equipment, then first trainable mastery.
  for (const id of ['miso', 'tonkotsu'] as const) {
    if (!s.unlockedRecipes.includes(id) && canSpend(s, reserve, RECIPE_UNLOCKS[id].cost)) {
      const bought = next(s, unlockRecipe(s, id));
      if (bought !== s) {
        s = bought;
        break;
      }
    }
  }
  // Kitchen perks: buy every affordable equipment level in priority order.
  for (const id of EQUIPMENT_ORDER) {
    while (canSpend(s, reserve, equipmentCost(id, s))) {
      const bought = next(s, buyEquipment(s, id));
      if (bought === s) break;
      s = bought;
    }
  }
  for (const id of s.unlockedRecipes) {
    if (!canSpend(s, reserve, masteryCost(s.mastery[id]))) continue;
    const trained = next(s, trainMastery(s, id));
    if (trained !== s) {
      s = trained;
      break;
    }
  }
  return s;
}

/** Evening upgrades. Chill buys only tiers with a two-tier safety margin. */
export function eveningSpend(state: SimState, style: PolicyStyle): SimState {
  if (style === 'chill') {
    const up = upgradeInfo(state);
    let s = state;
    if (up && s.economy.fishCoins >= 2 * up.cost + AUTOPILOT_RESERVE) {
      s = next(s, upgradeTier(s));
    }
    return furnishToCapacity(s, Math.max(0, s.economy.fishCoins - AUTOPILOT_RESERVE));
  }
  return spendSequence(state, style === 'reference' ? AUTOPILOT_RESERVE : 0);
}

/** 8 seeds x 30 days per style from the balance harness. */
export function runLiveSimulation(seed: number, days: number, style: PolicyStyle): LiveSimSummary {
  const policy = makePolicy(style);
  let state = createSimState(seed, 'cart');
  const reports: DayReport[] = [];
  const history: SimState[] = [];
  let failedBowls = 0;
  let brokeBlockedDays = 0;
  for (let d = 0; d < days; d++) {
    history.push(state); // pre-service, after the previous evening's spend
    const specialId = dealMorningSpecials(seed, state.clock.day)[0];
    let day = startDay(state, { specialId, weather: 'clear' });
    for (let t = 0; t <= DAY_TICKS && day.phase !== 'closed'; t++) {
      const result = step(state, day, policy(state, day));
      day = result.day;
      for (const ev of result.events) {
        if (ev.type === 'served' && (ev.quality ?? 100) < 60) failedBowls++;
      }
    }
    const settled = settle(state, day);
    state = settled.state;
    reports.push(settled.report);
    if (day.tally.served === 0) brokeBlockedDays++;
    state = eveningSpend(state, style);
  }
  const minRepDelta = reports.length === 0 ? 0 : Math.min(...reports.map((r) => r.reputationDelta));
  return { finalState: state, reports, history, failedBowls, minRepDelta, brokeBlockedDays };
}
