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
import type { EquipmentId, RecipeId, SimState, UpgradeInfo } from '@nyan-noodle/sim';
import type { LiveBridge } from './liveBridge';

export type ShopAction =
  | { readonly kind: 'unlock-recipe'; readonly recipe: RecipeId }
  | { readonly kind: 'train-mastery'; readonly recipe: RecipeId }
  | { readonly kind: 'buy-equipment'; readonly equipment: EquipmentId }
  | { readonly kind: 'hire-staff' }
  | { readonly kind: 'level-staff'; readonly staffId: number }
  | { readonly kind: 'upgrade-tier'; readonly info: UpgradeInfo }
  | { readonly kind: 'furnish-seats' };

export type ShopActionResult =
  | { readonly ok: true; readonly message?: string; readonly tierUpgraded?: boolean }
  | { readonly ok: false; readonly reason: string };

type Transition =
  | {
      readonly ok: true;
      readonly state: SimState;
      readonly message?: string;
      readonly tierUpgraded?: boolean;
    }
  | { readonly ok: false; readonly reason: string };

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
const nope = (reason: string) => ({ ok: false as const, reason });

/** Deterministic, pure state transition for one catalogue purchase. */
function applyPure(state: SimState, action: ShopAction): Transition {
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
        : nope(describeProgressionError(result.reason));
    }
    case 'buy-equipment': {
      const result = buyEquipment(state, action.equipment);
      return result.ok
        ? { ...say('Kitchen upgraded'), state: result.state }
        : nope(describeProgressionError(result.reason));
    }
    case 'hire-staff': {
      const result = hireStaff(state);
      return result.ok
        ? { ...say('New cat hired'), state: result.state }
        : nope(describeProgressionError(result.reason));
    }
    case 'level-staff': {
      const result = levelStaff(state, action.staffId);
      return result.ok
        ? { ...say('Staff levelled'), state: result.state }
        : nope(describeProgressionError(result.reason));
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
        : nope(describeBuildError(result.reason));
    }
    case 'furnish-seats': {
      const purchase = seatPurchase(state);
      if (!purchase.available) return nope('No open spot');
      const after = furnishToCapacity(state, state.economy.fishCoins);
      const added =
        activeSeats(state.tierId, after.items).length -
        activeSeats(state.tierId, state.items).length;
      return added > 0
        ? { ok: true, state: after, message: `Added +${added} seats` }
        : nope('No open spot');
    }
  }
}

/** Apply a catalogue action through the live bridge, committing only in morning/closing. */
export function applyShopAction(bridge: LiveBridge, action: ShopAction): ShopActionResult {
  const state = bridge.getState().save.state;
  const result = applyPure(state, action);
  if (!result.ok) return result;
  const committed = bridge.commitShopState(result.state, { tierUpgraded: result.tierUpgraded });
  return committed
    ? { ok: true, message: result.message, tierUpgraded: result.tierUpgraded }
    : nope('Cannot shop right now');
}
