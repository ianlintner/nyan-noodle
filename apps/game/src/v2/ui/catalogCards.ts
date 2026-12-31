/** NN-G4.4 pure card model for the catalogue. No Phaser, no DOM, ASCII text only. */
import {
  EQUIPMENT,
  MASTERY_MAX,
  MASTERY_STARS,
  RECIPES,
  RECIPE_UNLOCKS,
  STAFF_HIRE_COST,
  STAFF_HIRE_STARS,
  STAFF_LEVEL_MAX,
  STAFF_NAMES,
  getTier,
  live,
  masteryCost,
  staffLevelCost,
  upgradeInfo,
} from '@nyan-noodle/sim';
import type { SimState } from '@nyan-noodle/sim';
import { previewShopAction, seatPurchase, type ShopAction } from '../meta/shopActions';
import type { CatalogTab } from './catalogLayout';

export const CARDS_PER_PAGE = 3;

export type CatalogCard = {
  readonly title: string;
  /** Pip meter; drawn as squares because the bitmap font is ASCII only. */
  readonly meter?: { readonly level: number; readonly max: number };
  readonly stat: string;
  readonly info: string;
  /** Why the button is not lit; empty when it is. */
  readonly note: string;
  readonly price: string;
  readonly action: ShopAction;
  readonly enabled: boolean;
};

const PERKS = { knives: '+3 quality', burner: '+2 stock', signboard: '+8% cats' } as const;

export const starText = (n: number): string => `${n} star${n === 1 ? '' : 's'}`;

type Draft = Omit<CatalogCard, 'enabled' | 'note'> & { cost: number; stars: number };

function finish(state: SimState, draft: Draft): CatalogCard {
  const { cost, stars, ...rest } = draft;
  const result = previewShopAction(state, rest.action);
  if (result.ok) return { ...rest, note: '', enabled: true };
  const short = cost - state.economy.fishCoins;
  const note = {
    stars: `Need ${starText(stars)}`,
    coins: `Short ${short}c`,
    maxed: 'Maxed out',
    'no-spot': 'No open spot',
    'seats-full': 'Seats full',
    other: 'Not yet',
  }[result.block];
  return { ...rest, note, enabled: false };
}

function recipeCards(state: SimState): CatalogCard[] {
  return Object.values(RECIPES)
    .slice(0, CARDS_PER_PAGE)
    .map((r: (typeof RECIPES)[keyof typeof RECIPES]) => {
      const level = state.mastery[r.id] ?? 0;
      const owned = state.unlockedRecipes.includes(r.id);
      const maxed = owned && level >= MASTERY_MAX;
      const cost = owned ? masteryCost(level) : RECIPE_UNLOCKS[r.id].cost;
      return finish(state, {
        title: r.name,
        meter: { level, max: MASTERY_MAX },
        stat: `L${level}`,
        info: owned ? 'Mastery' : 'New recipe',
        price: maxed ? 'MAX' : `${cost}c`,
        action: { kind: owned ? 'train-mastery' : 'unlock-recipe', recipe: r.id },
        cost,
        stars: owned ? (MASTERY_STARS[level] ?? 0) : RECIPE_UNLOCKS[r.id].stars,
      });
    });
}

function kitchenCards(state: SimState): CatalogCard[] {
  return EQUIPMENT.slice(0, CARDS_PER_PAGE).map((e) => {
    const level = state.equipment[e.id] ?? 0;
    const cost = e.costs[level] ?? 0;
    return finish(state, {
      title: e.name,
      meter: { level, max: e.maxLevel },
      stat: `L${level}`,
      info: PERKS[e.id],
      price: level >= e.maxLevel ? 'MAX' : `${cost}c`,
      action: { kind: 'buy-equipment', equipment: e.id },
      cost,
      stars: e.stars[level] ?? 0,
    });
  });
}

/** Station names follow roster order, as in the live sim. */
const roleName = (index: number): string => live.STATION_ROLES[index] ?? 'floor';

function staffCards(state: SimState): CatalogCard[] {
  const roster = state.staff.roster;
  const cards = roster.map((s, i) =>
    finish(state, {
      title: s.name.slice(0, 10),
      meter: { level: s.level, max: STAFF_LEVEL_MAX },
      stat: `L${s.level}`,
      info: roleName(i),
      price: s.level >= STAFF_LEVEL_MAX ? 'MAX' : `${staffLevelCost(s.level)}c`,
      action: { kind: 'level-staff', staffId: s.id },
      cost: staffLevelCost(s.level),
      stars: 0,
    }),
  );
  const name = STAFF_NAMES[roster.length];
  if (name) {
    const stars = STAFF_HIRE_STARS[roster.length] ?? 0;
    cards.push(
      finish(state, {
        title: name,
        stat: `Hire: ${starText(stars)}`,
        info: roleName(roster.length),
        price: `${STAFF_HIRE_COST}c`,
        action: { kind: 'hire-staff' },
        cost: STAFF_HIRE_COST,
        stars,
      }),
    );
  }
  return cards;
}

function expandCards(state: SimState): CatalogCard[] {
  const info = upgradeInfo(state);
  const now = getTier(state.tierId);
  const next = info ? getTier(info.tierId) : null;
  const seat = seatPurchase(state);
  const action: ShopAction = {
    kind: 'upgrade-tier',
    info: info ?? { tierId: state.tierId, cost: 0, reputation: 0 },
  };
  return [
    finish(state, {
      title: (next ?? now).name,
      stat: next ? `${now.seats}->${next.seats} seats` : 'Biggest shop',
      info: next ? `${now.stoves}->${next.stoves} stoves` : '',
      price: info ? `${info.cost}c` : 'MAX',
      action,
      cost: info?.cost ?? 0,
      stars: info?.reputation ?? 0,
    }),
    // Always shown (disabled when unaffordable or full) so the price stays visible.
    finish(state, {
      title: 'Add Seats',
      stat: 'This shop',
      info: 'More stools',
      price: seat.label,
      action: { kind: 'furnish-seats' },
      cost: seat.cost,
      stars: 0,
    }),
  ];
}

function allCards(state: SimState, tab: CatalogTab): CatalogCard[] {
  if (tab === 'recipes') return recipeCards(state);
  if (tab === 'kitchen') return kitchenCards(state);
  if (tab === 'staff') return staffCards(state);
  return expandCards(state);
}

export function catalogPages(state: SimState, tab: CatalogTab, perPage = CARDS_PER_PAGE): number {
  return Math.max(1, Math.ceil(allCards(state, tab).length / perPage));
}

export function catalogCards(
  state: SimState,
  tab: CatalogTab,
  page: number,
  perPage = CARDS_PER_PAGE,
): CatalogCard[] {
  return allCards(state, tab).slice(page * perPage, (page + 1) * perPage);
}
