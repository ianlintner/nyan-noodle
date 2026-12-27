import { RECIPES } from './recipes';
import type { RecipeId } from './recipes';
import { MASTERY_PRICE_PER_LEVEL } from './progression';
import type { ActionResult } from './progression';
import { STOCK_CAP_BY_TIER } from './balance';
import { getTier } from './shop';
import type { ShopTierId } from './shop';
import type { SimState } from './state';

export const STOCK_BOWL_COST = 3;
/** Free bowls from the neighbour's pantry when the cupboard and wallet are both empty. */
export const NEIGHBOUR_PANTRY_BOWLS = 5;
/** Pantry size of the smallest tiers; bigger venues hold more (see `stockCap`). */
export const STOCK_CAP = STOCK_CAP_BY_TIER.cart;

/** Bowls of stock the current tier's pantry holds. */
export function stockCap(tierId: ShopTierId): number {
  return STOCK_CAP_BY_TIER[tierId];
}
export const PRICE_STEP = 0.1;
export const PRICE_ADJUST_MIN = -3;
export const PRICE_ADJUST_MAX = 3;

/** Menu actually served: owned and switched on (never empty). */
export function effectiveMenu(state: SimState): readonly RecipeId[] {
  const on = state.menu.filter((id) => state.unlockedRecipes.includes(id));
  return on.length > 0 ? on : state.unlockedRecipes.slice(0, 1);
}

/** Sale price of one plain bowl: list price x tier x reputation x mastery x price step. */
export function salePrice(state: SimState, id: RecipeId): number {
  const tier = getTier(state.tierId).pricePremium;
  const rep = 1 + Math.min(state.economy.reputation, 5) * 0.02;
  const mastery = 1 + state.mastery[id] * MASTERY_PRICE_PER_LEVEL;
  const step = 1 + state.priceAdjust[id] * PRICE_STEP;
  return Math.max(1, Math.round(RECIPES[id].basePrice * tier * rep * mastery * step));
}

export function toggleMenu(state: SimState, id: RecipeId): ActionResult {
  if (!state.unlockedRecipes.includes(id)) return { ok: false, reason: 'not-owned' };
  if (state.menu.includes(id)) {
    if (state.menu.length <= 1) return { ok: false, reason: 'last-recipe' };
    return { ok: true, state: { ...state, menu: state.menu.filter((m) => m !== id) } };
  }
  return { ok: true, state: { ...state, menu: [...state.menu, id] } };
}

export function adjustPrice(state: SimState, id: RecipeId, delta: number): ActionResult {
  if (!state.unlockedRecipes.includes(id)) return { ok: false, reason: 'not-owned' };
  // Only whole steps are price changes; junk (NaN, fractions, Infinity) must not reach the
  // saved state, where it would serialize as `null` and poison the next load.
  if (!Number.isInteger(delta)) return { ok: false, reason: 'unknown' };
  const next = Math.min(
    PRICE_ADJUST_MAX,
    Math.max(PRICE_ADJUST_MIN, state.priceAdjust[id] + delta),
  );
  return { ok: true, state: { ...state, priceAdjust: { ...state.priceAdjust, [id]: next } } };
}

/** Buy up to `bowls` of stock (clamped by the cap and what the player can afford). */
export function buyStock(state: SimState, bowls: number): ActionResult {
  // Reject malformed quantities (NaN, fractions, Infinity): `Math.min(NaN, ...)` is NaN and
  // would be written into the save as `null`.
  if (!Number.isInteger(bowls) || bowls < 1) return { ok: false, reason: 'unknown' };
  const room = stockCap(state.tierId) - state.stock;
  const affordable = Math.floor(state.economy.fishCoins / STOCK_BOWL_COST);
  const n = Math.min(bowls, room, affordable);
  if (room <= 0) return { ok: false, reason: 'maxed' };
  if (n <= 0) return { ok: false, reason: 'need-coins' };
  const cost = n * STOCK_BOWL_COST;
  return {
    ok: true,
    state: {
      ...state,
      stock: state.stock + n,
      stockSpent: state.stockSpent + cost,
      economy: { ...state.economy, fishCoins: state.economy.fishCoins - cost },
    },
  };
}

/** True when the cupboard is bare, buying is unaffordable and today's pantry is unused. */
export function pantryOffer(state: SimState): boolean {
  return (
    state.stock <= 0 &&
    state.economy.fishCoins < STOCK_BOWL_COST &&
    state.pantryDay !== state.clock.day
  );
}

/**
 * Once a day a neighbour lends a few bowls so a broke shop can always open. Pure: the
 * returned state records the day the favour was used, so it cannot be claimed twice.
 */
export function neighbourPantry(state: SimState): ActionResult {
  if (state.stock > 0) return { ok: false, reason: 'has-stock' };
  if (state.economy.fishCoins >= STOCK_BOWL_COST) return { ok: false, reason: 'can-afford' };
  if (state.pantryDay === state.clock.day) return { ok: false, reason: 'pantry-used' };
  const bowls = Math.min(stockCap(state.tierId), NEIGHBOUR_PANTRY_BOWLS);
  if (bowls <= 0) return { ok: false, reason: 'maxed' };
  return {
    ok: true,
    state: { ...state, stock: bowls, pantryDay: state.clock.day },
  };
}
