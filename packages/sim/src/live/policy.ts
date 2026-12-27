import { AUTOPILOT_RESERVE } from '../balance';
import { upgradeInfo, upgradeTier } from '../build';
import type { BuildResult } from '../build';
import { furnishToCapacity } from '../furnish';
import {
  RECIPE_UNLOCKS,
  STAFF_HIRE_COST,
  buyEquipment,
  hireStaff,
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

/** The next single cooking command for the currently focused cat. */
function cookStep(day: LiveDay, stop: (cat: CatVisit) => number, hold: number): Command | null {
  const cat = focused(day);
  if (!cat || cat.state !== 'waiting' || cat.served) return null;
  const counter = day.counter;
  if (counter.broth === null) return { t: 'ladle', broth: cat.recipeId, hold };
  if (counter.broth !== cat.recipeId) return null;
  if (counter.noodleScore === null) return { t: 'noodles', stop: stop(cat) };
  const missing = cat.requiredToppings.find((id) => !counter.toppingsAdded.includes(id));
  if (missing !== undefined) return { t: 'topping', id: missing };
  return { t: 'serve' };
}

/**
 * `chill`: every 15 ticks, one cooking command only. Broth hold 300 / noodle stop 350
 * yields a Warm bowl but never a failed one (C1 clamps quality to >= 60). Only the first
 * topping is added; a two-topping cat is served on the next reaction tick with what it has.
 */
function chillPolicy(): Policy {
  return (_state, day) => {
    if (day.tick % 15 !== 0) return [];
    const cat = focused(day);
    if (cat && cat.state === 'waiting' && !cat.served) {
      const counter = day.counter;
      if (counter.broth !== null && counter.noodleScore !== null) {
        if (counter.toppingsAdded.length === 0) {
          const first = cat.requiredToppings[0];
          if (first !== undefined) return [{ t: 'topping', id: first }];
        }
        // A single-topping bowl auto-serves on the topping command; a still-waiting
        // focused cat therefore has a second topping outstanding.
        if (cat.requiredToppings.length > 1 && counter.toppingsAdded.length >= 1) {
          return [{ t: 'serve' }];
        }
      }
    }
    const cooking = cookStep(day, () => CHILL_STOP, CHILL_HOLD);
    const hasStaff = day.stations.some((s) => s.level >= 1);
    const fullCoverage =
      hasStaff &&
      ['broth', 'noodles', 'toppings'].every((role) =>
        day.stations.some((s) => s.role === role && s.level >= 1),
      );
    if (hasStaff) {
      // Staff skip gold-rim bowls, so chill still hand-crafts those priority orders.
      const focus = focused(day);
      const goldRimWaiting = day.cats.find(
        (c) => c.state === 'waiting' && !c.served && isGoldRimOrder(c, true),
      );
      const goldRimUrgent = (goldRimWaiting?.waitTicks ?? 0) >= 40;
      if (
        goldRimWaiting &&
        day.counter.focusCatId !== goldRimWaiting.id &&
        (goldRimUrgent || (day.counter.broth === null && day.counter.noodleScore === null))
      ) {
        return [{ t: 'focus', cat: goldRimWaiting.id }];
      }
      if (focus && isGoldRimOrder(focus, true) && cooking) return [cooking];
      if (fullCoverage) return [];
      if (day.counter.focusCatId === null && oldestWaiting(day)) {
        return [{ t: 'focus', cat: oldestWaiting(day)!.id }];
      }
      return [];
    }
    if (cooking) return [cooking];
    const waiting = oldestWaiting(day);
    return waiting ? [{ t: 'focus', cat: waiting.id }] : [];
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
      const station = day.stations.find(
        (s) => s.role === 'broth' && day.tick >= s.pepCooldownUntilTick,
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
    const fullCoverage =
      hasStaff &&
      ['broth', 'noodles', 'toppings'].every((role) =>
        day.stations.some((s) => s.role === role && s.level >= 1),
      );
    const focus = focused(day);
    const goldRim =
      focus && focus.state === 'waiting' && !focus.served && isGoldRimOrder(focus, hasStaff);
    // Priority bowls are always hand-crafted by the player, even in a fully
    // staffed kitchen: staff skip them so the 95-100 quality craft stays possible.
    const goldRimUrgent = (goldRimWaiting?.waitTicks ?? 0) >= 40;
    if (
      goldRimWaiting &&
      day.counter.focusCatId !== goldRimWaiting.id &&
      (goldRimUrgent || (day.counter.broth === null && day.counter.noodleScore === null))
    ) {
      return [{ t: 'focus', cat: goldRimWaiting.id }];
    }
    // A fully staffed kitchen handles routine bowls on its own; the player only
    // hand-crafts gold-rim priority orders and keeps a cat focused for them.
    if (fullCoverage && !goldRim) {
      if (day.counter.focusCatId === null && waiting) {
        return [{ t: 'focus', cat: waiting.id }];
      }
      return [];
    }
    if (hasStaff && day.counter.broth === null) {
      if (day.counter.focusCatId === null && waiting) return [{ t: 'focus', cat: waiting.id }];
      // A broth station ladles at Stall+; never override its timer.
      if (day.stations.some((s) => s.role === 'broth' && s.level >= 1) && !goldRim) return [];
    }
    if (!hasStaff && day.counter.broth === null && day.counter.focusCatId === null && waiting) {
      return [{ t: 'focus', cat: waiting.id }];
    }
    const stop = (cat: CatVisit): number => FIRM_STOP[cat.firmness];
    const cooking = cookStep(day, stop, BROTH_HOLD);
    return cooking ? [cooking] : [];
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
  if (canSpend(s, reserve, STAFF_HIRE_COST)) s = next(s, hireStaff(s));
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
  for (const id of EQUIPMENT_ORDER) {
    if (canSpend(s, reserve, equipmentCost(id, s))) {
      const bought = next(s, buyEquipment(s, id));
      if (bought !== s) {
        s = bought;
        break;
      }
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
