import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { createSimState, type SimState } from '@nyan-noodle/sim';
import { catalogCards } from './CatalogSheet';

/** Stall with the two furthest stools removed and the given wallet. */
const seatShortState = (coins: number): SimState => {
  const state = createSimState(42, 'stall');
  const stools = state.items
    .filter((i) => i.kind === 'stool')
    .sort((a, b) => a.x - b.x);
  const drop = new Set(stools.slice(-2).map((i) => i.id));
  return {
    ...state,
    items: state.items.filter((i) => !drop.has(i.id)),
    economy: { ...state.economy, fishCoins: coins },
  };
};

describe('catalogCards expand seats card (NN-G4.4)', () => {
  it('shows Add Seats, buyable, when the wallet covers the stool', () => {
    const cards = catalogCards(seatShortState(20), 'expand', 0);
    expect(cards).toHaveLength(2);
    expect(cards[1]).toMatchObject({ title: 'Add Seats', price: 'Add Seat 20c', enabled: true });
  });

  it('keeps the seats card visible, disabled, when the wallet is empty', () => {
    const cards = catalogCards(seatShortState(0), 'expand', 0);
    expect(cards).toHaveLength(2);
    expect(cards[1]).toMatchObject({ title: 'Add Seats', price: 'Add Seat 20c', enabled: false });
  });

  it('shows Seats Full, disabled, at capacity', () => {
    const state = createSimState(42, 'stall');
    const cards = catalogCards(state, 'expand', 0);
    expect(cards).toHaveLength(2);
    expect(cards[1]).toMatchObject({ title: 'Add Seats', price: 'Seats Full', enabled: false });
  });
});
