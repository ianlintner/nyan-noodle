import { describe, expect, it, vi } from 'vitest';
import { createSimState, getFurniture, masteryCost, nextFurnishing } from '@nyan-noodle/sim';
import { LiveBridge } from './liveBridge';
import { applyShopAction, seatPurchase } from './shopActions';
import type { V2Flags } from '../boot/flag';

const flags = (): V2Flags => ({ v2: true, seed: 41 }) as V2Flags;
function morning(): LiveBridge {
  const b = new LiveBridge(flags());
  b.openMorning();
  return b;
}

describe('shop actions (NN-G4.4)', () => {
  it('deducts coins when mastering a recipe and persists the new state', () => {
    const b = morning();
    const before = b.getState().save.state;
    const coins = before.economy.fishCoins + 300;
    b.commitShopState({ ...before, economy: { ...before.economy, fishCoins: coins } });
    const result = applyShopAction(b, { kind: 'train-mastery', recipe: 'shoyu' });
    expect(result.ok).toBe(true);
    expect(b.getState().save.state.mastery.shoyu).toBe(before.mastery.shoyu + 1);
    expect(b.getState().save.state.economy.fishCoins).toBe(
      coins - masteryCost(before.mastery.shoyu),
    );
  });

  it('rejects a purchase during service', () => {
    const b = morning();
    b.startDay();
    expect(applyShopAction(b, { kind: 'hire-staff' })).toMatchObject({ ok: false });
  });

  it('reports an unaffordable hire without changing state', () => {
    const b = morning();
    const before = b.getState().save.state;
    b.commitShopState({ ...before, economy: { ...before.economy, fishCoins: 0 } });
    const result = applyShopAction(b, { kind: 'hire-staff' });
    expect(result).toMatchObject({ ok: false });
    expect(b.getState().save.state.economy.fishCoins).toBe(0);
  });

  it('prices the next seat and disables it when at cap or broke', () => {
    const state = createSimState(3, 'cart');
    const next = nextFurnishing(state);
    if (next) {
      expect(seatPurchase(state)).toMatchObject({
        cost: getFurniture(next).cost,
        label: `Add ${next === 'stool' ? 'Seat' : 'Stove'} ${getFurniture(next).cost}c`,
      });
    }
    const broke = { ...state, economy: { ...state.economy, fishCoins: 0 } };
    expect(seatPurchase(broke).available).toBe(false);
    vi.restoreAllMocks();
  });
});
