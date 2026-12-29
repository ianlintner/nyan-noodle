/** G4.4 shop actions: pure sim progression calls funnelled through the phase-guarded bridge. */
import {
  activeSeats,
  buyEquipment,
  describeBuildError,
  describeProgressionError,
  furnishToCapacity,
  getFurniture,
  getTier,
  hireStaff,
  levelStaff,
  nextFurnishing,
  trainMastery,
  unlockRecipe,
  upgradeTier,
} from '@nyan-noodle/sim';
import type {
  EquipmentId,
  ProgressionError,
  RecipeId,
  SimState,
  UpgradeInfo,
} from '@nyan-noodle/sim';
import type { LiveBridge } from './liveBridge';

export type ShopAction =
  | { readonly kind: 'unlock-recipe'; readonly recipe: RecipeId }
  | { readonly kind: 'train-mastery'; readonly recipe: RecipeId }
  | { readonly kind: 'buy-equipment'; readonly equipment: EquipmentId }
  | { readonly kind: 'hire-staff' }
  | { readonly kind: 'level-staff'; readonly staffId: number }
  | { readonly kind: 'upgrade-tier'; readonly info: UpgradeInfo }
  | { readonly kind: 'furnish-seats' };

export type ShopBlock = 'stars' | 'coins' | 'maxed' | 'no-spot' | 'seats-full' | 'other';

export type ShopActionResult =
  | { readonly ok: true; readonly message?: string; readonly tierUpgraded?: boolean }
  | { readonly ok: false; readonly reason: string; readonly block?: ShopBlock };

type Transition =
  | {
      readonly ok: true;
      readonly state: SimState;
      readonly message?: string;
      readonly tierUpgraded?: boolean;
    }
  | { readonly ok: false; readonly reason: string; readonly block: ShopBlock };

/** Cost and availability of the next Add Seats purchase, for the Expand tab CTA. */
export function seatPurchase(state: SimState): { cost: number; available: boolean; label: string } {
  const next = nextFurnishing(state);
  if (!next) return { cost: 0, available: false, label: 'Seats Full' };
  const cost = getFurniture(next).cost;
  return {
    cost,
    available: state.economy.fishCoins >= cost,
    label: `Add ${next === 'stool' ? 'Seat' : 'Stove'} ${cost}c`,
  };
}

const say = (message: string) => ({ ok: true as const, message });
const BLOCKS: Readonly<Record<string, ShopBlock>> = {
  'need-stars': 'stars',
  reputation: 'stars',
  'need-coins': 'coins',
  funds: 'coins',
  maxed: 'maxed',
  'max-tier': 'maxed',
  'roster-full': 'maxed',
};
const nope = (reason: string, block: ShopBlock) => ({ ok: false as const, reason, block });
const refused = (code: ProgressionError) =>
  nope(describeProgressionError(code), BLOCKS[code] ?? 'other');

/**
 * Deterministic, pure state transition for one catalogue purchase. The sheet asks
 * it whether a button may be lit, so the button and the sim cannot disagree.
 */
export function previewShopAction(state: SimState, action: ShopAction): Transition {
  switch (action.kind) {
    case 'unlock-recipe':
    case 'train-mastery': {
      const result =
        action.kind === 'unlock-recipe'
          ? unlockRecipe(state, action.recipe)
          : trainMastery(state, action.recipe);
      return result.ok
        ? {
            ok: true,
            state: result.state,
            message: action.kind === 'unlock-recipe' ? 'Recipe unlocked' : 'Mastery up',
          }
        : refused(result.reason);
    }
    case 'buy-equipment': {
      const result = buyEquipment(state, action.equipment);
      return result.ok
        ? { ...say('Kitchen upgraded'), state: result.state }
        : refused(result.reason);
    }
    case 'hire-staff': {
      const result = hireStaff(state);
      return result.ok ? { ...say('New cat hired'), state: result.state } : refused(result.reason);
    }
    case 'level-staff': {
      const result = levelStaff(state, action.staffId);
      return result.ok ? { ...say('Staff levelled'), state: result.state } : refused(result.reason);
    }
    case 'upgrade-tier': {
      const result = upgradeTier(state);
      return result.ok
        ? {
            ok: true,
            state: result.state,
            message: `Welcome to ${getTier(action.info.tierId).name}!`,
            tierUpgraded: true,
          }
        : nope(describeBuildError(result.reason), BLOCKS[result.reason] ?? 'other');
    }
    case 'furnish-seats': {
      const next = nextFurnishing(state);
      if (!next) return nope('Seats are full', 'seats-full');
      if (state.economy.fishCoins < getFurniture(next).cost) return refused('need-coins');
      const after = furnishToCapacity(state, state.economy.fishCoins);
      const bought = after.items.length - state.items.length;
      if (bought <= 0) return nope('No open spot', 'no-spot');
      const seats =
        activeSeats(state.tierId, after.items).length -
        activeSeats(state.tierId, state.items).length;
      const message = seats > 0 ? `Added +${seats} seats` : `Added +${bought} stoves`;
      return { ok: true, state: after, message };
    }
  }
}

/** Apply a catalogue action through the live bridge, committing only in morning/closing. */
export function applyShopAction(bridge: LiveBridge, action: ShopAction): ShopActionResult {
  const state = bridge.getState().save.state;
  const result = previewShopAction(state, action);
  if (!result.ok) return result;
  const committed = bridge.commitShopState(result.state, { tierUpgraded: result.tierUpgraded });
  return committed
    ? { ok: true, message: result.message, tierUpgraded: result.tierUpgraded }
    : nope('Cannot shop right now', 'other');
}
