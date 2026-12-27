import { PEP_COOLDOWN_TICKS, STATION_ROLES } from './constants';
import type { CatVisit, LiveEvent, StationState } from './types';
import type { StaffModel } from '../staff';
import type { Draft } from './cats';
import { freshCounter, maybeAutoServe } from './counter';
import { applyPet, collectTip } from './flow';

/** Fixed role mapping by roster index; the player station is not in this list. */
export function buildStations(staff: StaffModel): readonly StationState[] {
  return staff.roster.map((member, idx) => ({
    staffId: member.id,
    role: STATION_ROLES[idx] ?? 'floor',
    level: member.level,
    pepUntilTick: -PEP_COOLDOWN_TICKS,
    pepCooldownUntilTick: 0,
    busyUntilTick: -1,
  }));
}

/** Regulars and every fourth cat are priority bowls the player hand-crafts. */
export function isGoldRimOrder(
  cat: Pick<CatVisit, 'id' | 'regularIndex'>,
  hasStaff: boolean,
): boolean {
  return hasStaff && (cat.regularIndex !== null || cat.id % 4 === 0);
}

/** L1..L5 quality ladder: 72 / 77 / 82 / 87 / 92, all 92 during Pep. */
export function staffQuality(level: number, pepActive: boolean): number {
  return pepActive ? 92 : Math.min(92, 72 + 5 * (Math.max(1, level) - 1));
}

/** Exact score ladder: 300 / 425 / 550 / 675 / 800, 800 under Pep. */
export function staffScore(level: number, pepActive: boolean): number {
  return Math.floor(((staffQuality(level, pepActive) - 60) * 1000 + 20) / 40);
}

type Cat = Draft['cats'][number];

const isPep = (d: Draft, s: StationState): boolean => s.pepUntilTick > d.tick;

function setBusy(d: Draft, idx: number, until: number): void {
  d.stations = d.stations.map((s, i) => (i === idx ? { ...s, busyUntilTick: until } : s));
}

function clearBusy(d: Draft, roles: readonly StationState['role'][]): void {
  d.stations = d.stations.map((s) => (roles.includes(s.role) ? { ...s, busyUntilTick: -1 } : s));
}

function stationAt(d: Draft, idx: number, role: StationState['role']): StationState | undefined {
  const s = d.stations[idx];
  return s && s.level >= 1 && s.role === role ? s : undefined;
}

function hasStaff(d: Draft): boolean {
  return d.stations.some((s) => s.level >= 1);
}

/** Oldest waiting, non-gold-rim cat (priority bowls stay for the player). */
function routineCat(d: Draft): Cat | undefined {
  const staff = hasStaff(d);
  return d.cats.find((c) => c.state === 'waiting' && !c.served && !isGoldRimOrder(c, staff));
}

/** Focus the oldest routine cat if the counter is empty. */
function autoFocus(d: Draft): void {
  if (d.counter.focusCatId !== null) return;
  const cat = routineCat(d);
  if (cat) d.counter = freshCounter(d, cat.id);
}

function focusedRoutine(d: Draft): Cat | undefined {
  autoFocus(d);
  const cat = d.cats.find((c) => c.id === d.counter.focusCatId);
  if (!cat || cat.state !== 'waiting' || cat.served) return undefined;
  if (isGoldRimOrder(cat, hasStaff(d))) return undefined;
  return cat;
}

/** Compatibility wrapper for the historic broth-only station step. */
export function stepBrothStation(d: Draft): void {
  stepStations(d, []);
}

/** Duration trims from an all-round colleague currently in Pep. */
function pepTrim(d: Draft, idx: number): number {
  return d.stations.some(
    (s, i) => i !== idx && s.role === 'all-round' && s.level >= 1 && isPep(d, s),
  )
    ? 2
    : 0;
}

/** Place one missing topping and attach the override on the final one. */
function placeTopping(
  d: Draft,
  cat: Cat,
  level: number,
  pep: boolean,
  events: LiveEvent[],
  knivesBonus: number,
): void {
  const missing = cat.requiredToppings.find((t) => !d.counter.toppingsAdded.includes(t));
  const complete = cat.requiredToppings.every((t) => d.counter.toppingsAdded.includes(t));
  // A later station can complete the bowl after Mochi's timer fired; attach the
  // staff score then, but only for a bowl whose toppings really are all present.
  if (missing === undefined) {
    if (complete && d.counter.toppingScoreOverride === undefined) {
      d.counter = { ...d.counter, toppingScoreOverride: staffScore(level, pep) };
    }
    maybeAutoServe(d, events, knivesBonus);
    return;
  }
  const { toppingScoreOverride: _, ...rest } = d.counter;
  d.counter = { ...rest, toppingsAdded: [...d.counter.toppingsAdded, missing] };
  if (cat.requiredToppings.every((t) => d.counter.toppingsAdded.includes(t))) {
    d.counter = { ...d.counter, toppingScoreOverride: staffScore(level, pep) };
  }
  events.push({ type: 'step', tick: d.tick, catId: cat.id, value: 'topping' });
  maybeAutoServe(d, events, knivesBonus);
}

/** Step (6): five stations act in roster order; gold-rim bowls are left clean. */
export function stepStations(d: Draft, events: LiveEvent[], knivesBonus = 0): void {
  // 0: Momo (broth) auto-focuses, arms and completes a ladle timer.
  const broth = stationAt(d, 0, 'broth');
  if (broth) autoFocus(d);
  const brothCat = broth ? focusedRoutine(d) : undefined;
  if (broth && brothCat && d.counter.broth === null) {
    if (broth.busyUntilTick === d.tick) {
      d.counter = {
        ...d.counter,
        broth: brothCat.recipeId,
        brothScore: staffScore(broth.level, isPep(d, broth)),
      };
      setBusy(d, 0, -1);
    } else if (broth.busyUntilTick < d.tick) {
      setBusy(d, 0, d.tick + Math.max(2, (isPep(d, broth) ? 6 : 10) - pepTrim(d, 0)));
    }
  }

  // 1: Taro (noodles) only starts once broth is in the bowl.
  const noodles = stationAt(d, 1, 'noodles');
  const noodleCat = noodles ? focusedRoutine(d) : undefined;
  if (noodles && noodleCat && d.counter.broth !== null && d.counter.noodleScore === null) {
    if (noodles.busyUntilTick === d.tick) {
      d.counter = {
        ...d.counter,
        noodleScore: staffScore(noodles.level, isPep(d, noodles)),
      };
      setBusy(d, 1, -1);
      maybeAutoServe(d, events, knivesBonus);
    } else if (noodles.busyUntilTick < d.tick) {
      setBusy(d, 1, d.tick + Math.max(2, (isPep(d, noodles) ? 5 : 10) - pepTrim(d, 1)));
    }
  }

  // 2: Mochi (toppings) adds one missing topping per timer.
  const toppings = stationAt(d, 2, 'toppings');
  const toppingCat = toppings ? focusedRoutine(d) : undefined;
  if (toppings && toppingCat && d.counter.broth !== null && d.counter.noodleScore !== null) {
    if (toppings.busyUntilTick === d.tick) {
      placeTopping(d, toppingCat, toppings.level, isPep(d, toppings), events, knivesBonus);
      setBusy(d, 2, -1);
    } else if (toppings.busyUntilTick < d.tick) {
      setBusy(d, 2, d.tick + Math.max(2, (isPep(d, toppings) ? 3 : 6) - pepTrim(d, 2)));
    }
  }

  // 3: Kiki (floor) collects tips and soothes the longest-waiting sleepy cat.
  const floor = stationAt(d, 3, 'floor');
  if (floor && d.tick % (isPep(d, floor) ? 8 : 15) === 0) {
    const tipped = d.cats.find((c) => c.pendingTip > 0);
    if (tipped) collectTip(d, tipped.id, events);
    const sleepy = d.cats
      .filter(
        (c) => c.state === 'waiting' && !c.served && c.waitTicks >= 120 && c.petCooldownTicks === 0,
      )
      .sort((a, b) => b.waitTicks - a.waitTicks || a.id - b.id)[0];
    if (sleepy) applyPet(d, sleepy.id, events);
  }

  // 4: Pudding (all-round) covers the first unfilled dedicated cooking step.
  stepAllRound(d, events, knivesBonus);
}

function stepAllRound(d: Draft, events: LiveEvent[], knivesBonus: number): void {
  const s = stationAt(d, 4, 'all-round');
  if (!s) return;
  const cat = focusedRoutine(d);
  const pep = isPep(d, s);
  if (!cat) return;
  const duration = Math.max(2, pep ? 4 : s.level >= 3 ? 6 : 8);
  const complete = s.busyUntilTick === d.tick;
  const armed = s.busyUntilTick > d.tick;
  const score = staffScore(s.level, pep);
  if (d.counter.broth === null) {
    if (complete) {
      d.counter = { ...d.counter, broth: cat.recipeId, brothScore: score };
      clearBusy(d, ['broth']);
      setBusy(d, 4, -1);
    } else if (!armed) setBusy(d, 4, d.tick + duration);
    return;
  }
  const dedicatedNoodles = d.stations.find((st) => st.role === 'noodles');
  if (d.counter.noodleScore === null) {
    if (dedicatedNoodles && dedicatedNoodles.busyUntilTick >= d.tick) return;
    if (complete) {
      d.counter = { ...d.counter, noodleScore: score };
      clearBusy(d, ['noodles']);
      setBusy(d, 4, -1);
      maybeAutoServe(d, events, knivesBonus);
    } else if (!armed) setBusy(d, 4, d.tick + duration);
    return;
  }
  const missing = cat.requiredToppings.find((t) => !d.counter.toppingsAdded.includes(t));
  if (missing === undefined) return;
  const dedicatedToppings = d.stations.find((st) => st.role === 'toppings');
  if (dedicatedToppings && dedicatedToppings.busyUntilTick >= d.tick) return;
  if (complete) {
    placeTopping(d, cat, s.level, pep, events, knivesBonus);
    clearBusy(d, ['toppings']);
    setBusy(d, 4, -1);
  } else if (!armed) setBusy(d, 4, d.tick + duration);
}
