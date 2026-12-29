import { describe, expect, it } from 'vitest';
import { createSimState, createStaff } from '@nyan-noodle/sim';
import { catalogCards, catalogPages } from '../ui/catalogCards';
import { CATALOG_TABS } from '../ui/catalogLayout';
import { validateSaveV2 } from './saveV2Validate';

const file = (state: unknown) => ({
  format: 'nyan-noodle-save-v2',
  v2Version: 1,
  savedAt: '2024-01-01T00:00:00.000Z',
  ftueDone: true,
  pace: '1x',
  manualServe: false,
  state,
});
const base = createSimState(42, 'stall');

describe('corrupt and legacy saves reach the catalogue safely', () => {
  it('returns a legal save unchanged', () => {
    const save = file({ ...base, staff: { roster: [createStaff(1, 'Momo', 3)] } });
    expect(validateSaveV2(save)).toBe(save);
  });

  it('repairs impossible levels and roster entries without losing coins or shop', () => {
    const { state } = validateSaveV2(
      file({
        ...base,
        economy: { ...base.economy, fishCoins: 777, reputation: 99 },
        mastery: { shoyu: 99, miso: -4, tonkotsu: 'x' },
        equipment: { knives: -1, burner: 8 },
        unlockedRecipes: ['shoyu', 'ghost'],
        menu: ['ghost'],
        staff: {
          roster: [null, 7, { id: 1, name: 'Momo', level: 42 }, { id: 1, name: 5, level: -2 }],
        },
      }),
    );
    expect(state.tierId).toBe('stall');
    expect(state.economy).toMatchObject({ fishCoins: 777, reputation: 5 });
    expect(state.mastery).toEqual({ shoyu: 5, miso: 0, tonkotsu: 0 });
    expect(state.equipment).toEqual({ knives: 0, burner: 3, signboard: 0 });
    expect(state.unlockedRecipes).toEqual(['shoyu']);
    expect(state.menu).toEqual(['shoyu']);
    expect(state.staff.roster.map((s) => [s.id, s.name, s.level])).toEqual([
      [1, 'Momo', 5],
      [2, 'Taro', 1],
    ]);
    for (const tab of CATALOG_TABS)
      for (let page = 0; page < catalogPages(state, tab); page++)
        expect(() => catalogCards(state, tab, page)).not.toThrow();
  });

  it('refuses a wallet that is not a finite number', () => {
    const state = { ...base, economy: { ...base.economy, fishCoins: Infinity } };
    expect(() => validateSaveV2(file(state))).toThrow(/economy/);
  });

  it('loads a version 2 save with the meta fields filled in', () => {
    const {
      menu: _m,
      priceAdjust: _p,
      stock: _s,
      stockSpent: _ss,
      mastery: _ma,
      equipment: _e,
      regulars: _r,
      goals: _g,
      pantryDay: _pd,
      ...old
    } = base;
    const { state } = validateSaveV2(file({ ...old, version: 2 }));
    expect(state.mastery).toEqual({ shoyu: 0, miso: 0, tonkotsu: 0 });
    expect(state.equipment).toEqual({ knives: 0, burner: 0, signboard: 0 });
  });
});
