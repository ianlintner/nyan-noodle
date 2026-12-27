import { RECIPES } from '../recipes';
import type { RecipeId, ToppingId } from '../recipes';
import {
  BROTH_BAND_HI,
  BROTH_BAND_LO,
  BROTH_DIST_SCALE,
  COMBO_MAX,
  COMBO_MIN,
  COMBO_STEP,
  EXTRA_CHASHU_COINS,
  FEVER_TIP_MULT,
  HEART_SPARKS,
  HOT_FRESH_TICKS,
  NOODLE_BANDS,
  NOODLE_DIST_SCALE,
  PEP_COOLDOWN_TICKS,
  PEP_DURATION_TICKS,
  QUALITY_BASE,
  QUALITY_SPAN,
  QUALITY_WARM_HI,
  QUALITY_WEIGHTS,
  REP_MILLI,
  SPECIAL_COZY_QUALITY,
  TIP_BONUS_HOT,
  TIP_BONUS_PURR,
  TIP_PCT,
} from './constants';
import type { Draft } from './cats';
import { addFlow, flowForBand } from './flow';
import type { BrothId, Command, Firmness, LiveEvent, SpecialId } from './types';

export type QualityBand = 'warm' | 'tasty' | 'purr-fect';

export function bandOf(quality: number): QualityBand {
  if (quality >= 90) return 'purr-fect';
  if (quality > QUALITY_WARM_HI) return 'tasty';
  return 'warm';
}

/** Broth hold score: inside the perfect band always 1000; C1 clamps to >= 0. */
export function brothScore(_broth: BrothId, hold: number): number {
  if (hold >= BROTH_BAND_LO && hold <= BROTH_BAND_HI) return 1000;
  const dist = hold < BROTH_BAND_LO ? BROTH_BAND_LO - hold : hold - BROTH_BAND_HI;
  return Math.max(0, 1000 - Math.floor((dist * 1000) / BROTH_DIST_SCALE));
}

/** Noodle stop score against the cat's ordered firmness. */
export function noodleScore(firmness: Firmness, stop: number): number {
  const [lo, hi] = NOODLE_BANDS[firmness];
  if (stop >= lo && stop <= hi) return 1000;
  const dist = stop < lo ? lo - stop : stop - hi;
  return Math.max(0, 1000 - Math.floor((dist * 1000) / NOODLE_DIST_SCALE));
}

/** Fraction of the required toppings present; none required -> perfect. */
export function toppingScore(required: readonly ToppingId[], added: readonly ToppingId[]): number {
  if (required.length === 0) return 1000;
  const matched = required.filter((id) => added.includes(id)).length;
  return Math.floor((1000 * matched) / required.length);
}

/** Integer-only cozy 60..100 quality with the weighted rounding from the spec. */
export function bowlQuality(
  broth: number,
  noodles: number,
  toppings: number,
  recipe: RecipeId,
  special: SpecialId,
  knivesBonus = 0,
): number {
  const weighted = Math.floor(
    (broth * QUALITY_WEIGHTS.broth +
      noodles * QUALITY_WEIGHTS.noodles +
      toppings * QUALITY_WEIGHTS.toppings +
      500) /
      1000,
  );
  const bonus =
    knivesBonus +
    (special === 'cozy-broth' && (recipe === 'miso' || recipe === 'tonkotsu')
      ? SPECIAL_COZY_QUALITY
      : 0);
  return Math.min(100, QUALITY_BASE + Math.floor((QUALITY_SPAN * weighted + 500) / 1000) + bonus);
}

/** All cooking-dependent bits of a `serve`, kept pure for direct unit testing. */
export interface ServeResult {
  readonly quality: number;
  readonly band: QualityBand;
  readonly hotFresh: boolean;
  readonly nextComboPct: number;
  readonly bowlCoin: number;
  readonly tipAmount: number;
  readonly extraSparks: number;
  readonly hearts: number;
  readonly repGain: number;
}

export function computeServe(d: Draft, catId: number, quality: number): ServeResult {
  const cat = d.cats.find((c) => c.id === catId);
  if (!cat) throw new Error('missing focused cat');
  const band = bandOf(quality);
  const hotFresh = cat.waitTicks <= HOT_FRESH_TICKS;
  const nextComboPct =
    hotFresh && quality >= 75
      ? Math.min(COMBO_MAX, d.comboPct + COMBO_STEP)
      : band === 'warm'
        ? Math.max(COMBO_MIN, d.comboPct - COMBO_STEP)
        : d.comboPct;
  const basePrice = d.basePrices[cat.recipeId];
  const bowlCoin = basePrice + (d.special === 'extra-chashu' ? EXTRA_CHASHU_COINS : 0);
  const feverMult = d.feverTicks > 0 ? FEVER_TIP_MULT : 100;
  const baseTip = Math.max(
    1,
    Math.floor((basePrice * TIP_PCT[band] * nextComboPct * feverMult + 500_000) / 1_000_000),
  );
  const tipAmount =
    baseTip +
    (quality >= 90 ? TIP_BONUS_PURR : 0) +
    (hotFresh ? TIP_BONUS_HOT : 0) +
    (d.stations.some((s) => s.role === 'toppings' && s.pepUntilTick > d.tick) ? 3 : 0);
  const extraSparks = HEART_SPARKS[band] + (d.special === 'regulars-night' ? 1 : 0);
  return {
    quality,
    band,
    hotFresh,
    nextComboPct,
    bowlCoin,
    tipAmount,
    extraSparks,
    hearts: 1 + extraSparks,
    repGain: REP_MILLI[band],
  };
}

/** Build a fresh counter with no own `toppingScoreOverride` key (hash stability). */
export function freshCounter(d: Draft, focusCatId: number | null): Draft['counter'] {
  return {
    focusCatId,
    broth: null,
    brothScore: null,
    noodleScore: null,
    toppingsAdded: [],
    manualServe: d.counter.manualServe,
  };
}

export function resetCounter(d: Draft): void {
  d.counter = freshCounter(d, null);
  clearCookingTimers(d);
}

/** Serve as soon as every required topping is on, unless the player serves by hand. */
export function maybeAutoServe(d: Draft, events: LiveEvent[], knivesBonus = 0): void {
  const id = d.counter.focusCatId;
  if (id === null || d.counter.manualServe) return;
  const cat = d.cats.find((c) => c.id === id);
  if (!cat || cat.state !== 'waiting' || cat.served) return;
  if (d.counter.broth === null || d.counter.noodleScore === null) return;
  const added = d.counter.toppingsAdded;
  if (!cat.requiredToppings.every((t) => added.includes(t))) return;
  applyServe(d, id, events, knivesBonus);
}

/** Commit the computed `serve` in the exact order from the spec. */
export function applyServe(d: Draft, catId: number, events: LiveEvent[], knivesBonus = 0): void {
  const cat = d.cats.find((c) => c.id === catId);
  if (!cat) return;
  const required = cat.requiredToppings;
  const score = d.counter.toppingScoreOverride ?? toppingScore(required, d.counter.toppingsAdded);
  const quality = bowlQuality(
    d.counter.brothScore ?? 0,
    d.counter.noodleScore ?? 0,
    score,
    cat.recipeId,
    d.special,
    knivesBonus,
  );
  const result = computeServe(d, catId, quality);
  cat.state = 'eating';
  cat.stateSinceTick = d.tick;
  cat.served = true;
  cat.pendingTip = result.tipAmount;
  d.stockRemaining -= 1;
  resetCounter(d);
  d.tally = {
    ...d.tally,
    served: d.tally.served + 1,
    coins: d.tally.coins + result.bowlCoin,
    hearts: d.tally.hearts + result.hearts,
    repMilli: d.tally.repMilli + result.repGain,
    perfects: d.tally.perfects + (result.quality >= 90 ? 1 : 0),
    warmBowls: d.tally.warmBowls + (result.band === 'warm' ? 1 : 0),
    tastyBowls: d.tally.tastyBowls + (result.band === 'tasty' ? 1 : 0),
  };
  d.comboPct = result.nextComboPct;
  flowForBand(d, result.band, events);
  events.push({ type: 'served', tick: d.tick, catId, amount: result.bowlCoin, quality });
  events.push({ type: 'heart', tick: d.tick, catId, amount: result.hearts });
}

/** Clear the busy timers of stations whose role covers a cooking step. */
export function clearCookingTimers(d: Draft, roles?: readonly string[]): void {
  const targets = roles ?? ['broth', 'noodles', 'toppings', 'all-round'];
  d.stations = d.stations.map((s) => (targets.includes(s.role) ? { ...s, busyUntilTick: -1 } : s));
}

/** Reset the counter for a new focus and cancel in-flight cooking timers with it. */
export function switchFocus(d: Draft, focusCatId: number | null): void {
  if (d.counter.focusCatId === focusCatId) return;
  d.counter = freshCounter(d, focusCatId);
  clearCookingTimers(d);
}

/** Apply one accepted cooking command to the working copy. */
export function applyCounterCommand(
  cmd: Command,
  d: Draft,
  events: LiveEvent[],
  knivesBonus = 0,
): void {
  const focused = d.cats.find((c) => c.id === d.counter.focusCatId);
  switch (cmd.t) {
    case 'focus':
      switchFocus(d, cmd.cat);
      return;
    case 'ladle':
      if (!focused) return;
      d.counter = {
        ...d.counter,
        broth: cmd.broth,
        brothScore: brothScore(cmd.broth, cmd.hold),
      };
      clearCookingTimers(d, ['broth', 'all-round']);
      events.push({ type: 'step', tick: d.tick, catId: focused.id, value: 'ladle' });
      return;
    case 'noodles':
      if (!focused) return;
      d.counter = { ...d.counter, noodleScore: noodleScore(focused.firmness, cmd.stop) };
      clearCookingTimers(d, ['noodles', 'all-round']);
      events.push({ type: 'step', tick: d.tick, catId: focused.id, value: 'noodles' });
      maybeAutoServe(d, events, knivesBonus);
      return;
    case 'topping': {
      const { toppingScoreOverride: _, ...rest } = d.counter;
      d.counter = {
        ...rest,
        toppingsAdded: [...d.counter.toppingsAdded, cmd.id],
      };
      clearCookingTimers(d, ['toppings', 'all-round']);
      if (focused) {
        events.push({ type: 'step', tick: d.tick, catId: focused.id, value: 'topping' });
      }
      maybeAutoServe(d, events, knivesBonus);
      return;
    }
    case 'serve':
      if (focused) applyServe(d, focused.id, events, knivesBonus);
      return;
    case 'pep': {
      d.stations = d.stations.map((s) =>
        s.staffId === cmd.staff
          ? {
              ...s,
              pepUntilTick: d.tick + PEP_DURATION_TICKS,
              pepCooldownUntilTick: d.tick + PEP_COOLDOWN_TICKS,
            }
          : s,
      );
      if (d.stations.some((s) => s.staffId === cmd.staff && s.role === 'floor')) {
        addFlow(d, 200, events);
      }
      return;
    }
    default:
      return;
  }
}

/** Required toppings always come from the pinned available list for a recipe. */
export function availableToppings(recipe: RecipeId): readonly ToppingId[] {
  return RECIPES[recipe].availableToppings;
}
