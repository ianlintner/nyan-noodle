import { describe, expect, it } from 'vitest';
import {
  buyEquipment,
  createSimState,
  createStaff,
  hireStaff,
  levelStaff,
  trainMastery,
  unlockRecipe,
  upgradeTier,
  type SimState,
} from '@nyan-noodle/sim';
import { previewShopAction, type ShopAction } from '../meta/shopActions';
import { catalogCards, catalogPages } from './catalogCards';
import { CATALOG_TABS } from './catalogLayout';

const wallet = (state: SimState, coins: number, stars = state.economy.reputation): SimState => ({
  ...state,
  economy: { ...state.economy, fishCoins: coins, reputation: stars },
});

/** Stall with the two furthest stools removed and the given wallet. */
const seatShortState = (coins: number): SimState => {
  const state = createSimState(42, 'stall');
  const stools = state.items.filter((i) => i.kind === 'stool').sort((a, b) => a.x - b.x);
  const drop = new Set(stools.slice(-2).map((i) => i.id));
  return wallet({ ...state, items: state.items.filter((i) => !drop.has(i.id)) }, coins);
};

const fullRoster = (level: number) => ({
  roster: ['Momo', 'Taro', 'Mochi', 'Kiki', 'Pudding'].map((n, i) => createStaff(i + 1, n, level)),
});

/** What the sim itself says about the action behind a button. */
const simAllows = (state: SimState, a: ShopAction): boolean => {
  if (a.kind === 'unlock-recipe') return unlockRecipe(state, a.recipe).ok;
  if (a.kind === 'train-mastery') return trainMastery(state, a.recipe).ok;
  if (a.kind === 'buy-equipment') return buyEquipment(state, a.equipment).ok;
  if (a.kind === 'hire-staff') return hireStaff(state).ok;
  if (a.kind === 'level-staff') return levelStaff(state, a.staffId).ok;
  if (a.kind === 'upgrade-tier') return upgradeTier(state).ok;
  return previewShopAction(state, a).ok;
};

describe('catalogue cards agree with the sim (NN-G4.4)', () => {
  const coins = [0, 19, 20, 39, 40, 49, 50, 59, 60, 79, 80, 150, 5000];
  const stars = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
  const bases = [
    createSimState(42, 'cart'),
    createSimState(42, 'grand-hall'),
    { ...createSimState(42, 'stall'), staff: fullRoster(2) },
    {
      ...createSimState(42, 'cart'),
      mastery: { shoyu: 5, miso: 0, tonkotsu: 0 },
      equipment: { knives: 3, burner: 1, signboard: 2 },
    },
  ];
  it('lights a button exactly when the purchase would succeed, and otherwise says why', () => {
    let checked = 0;
    for (const base of bases)
      for (const c of coins)
        for (const s of stars)
          for (const tab of CATALOG_TABS) {
            const state = wallet(base, c, s);
            for (let page = 0; page < catalogPages(state, tab); page++)
              for (const card of catalogCards(state, tab, page)) {
                const where = `${tab} ${card.title} coins ${c} stars ${s}`;
                expect(card.enabled, where).toBe(simAllows(state, card.action));
                expect(card.note === '', where).toBe(card.enabled);
                expect(
                  [card.title, card.stat, card.info, card.note, card.price].join(''),
                  `${where}: the bitmap font only has ASCII`,
                ).toMatch(/^[ -~]*$/);
                checked++;
              }
          }
    expect(checked).toBeGreaterThan(1000);
  });

  it('names the missing stars or coins', () => {
    const state = wallet(createSimState(42, 'cart'), 5000, 1);
    expect(catalogCards(state, 'recipes', 0)[2]).toMatchObject({ note: 'Need 2 stars' });
    expect(catalogCards(wallet(state, 50), 'recipes', 0)[1]).toMatchObject({ note: 'Short 10c' });
  });

  it('shows Kitchen perks, staff roles and the hire star gate', () => {
    const state = createSimState(42, 'cart');
    expect(catalogCards(state, 'kitchen', 0).map((c) => c.info)).toEqual([
      '+3 quality',
      '+2 stock',
      '+8% cats',
    ]);
    expect(catalogCards(state, 'staff', 0)[0]).toMatchObject({
      title: 'Momo',
      info: 'broth',
      stat: 'Hire: 1 star',
    });
  });

  it('has a last page on every tab', () => {
    const early = createSimState(42, 'cart');
    const late = { ...early, staff: fullRoster(5) };
    for (const tab of ['recipes', 'kitchen', 'expand'] as const) {
      expect(catalogPages(early, tab)).toBe(1);
      expect(catalogCards(early, tab, 1)).toEqual([]);
    }
    expect(catalogPages(early, 'staff')).toBe(1);
    expect(catalogPages(late, 'staff')).toBe(2);
    expect(catalogCards(late, 'staff', 1)).toHaveLength(2);
    expect(catalogCards(late, 'staff', 2)).toEqual([]);
  });

  it('keeps Add Seats visible: buyable, broke, full', () => {
    const [rich, broke, full] = [
      seatShortState(20),
      seatShortState(0),
      createSimState(42, 'stall'),
    ].map((s) => catalogCards(s, 'expand', 0)[1]);
    expect(rich).toMatchObject({ price: 'Add Seat 20c', enabled: true });
    expect(broke).toMatchObject({ price: 'Add Seat 20c', enabled: false, note: 'Short 20c' });
    expect(full).toMatchObject({ price: 'Seats Full', enabled: false, note: 'Seats full' });
  });
});
