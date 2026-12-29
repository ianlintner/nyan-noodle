/**
 * Imported and hand-edited saves can carry levels, rosters and recipe lists the
 * game could never produce. Repair them instead of refusing the save, so coins,
 * shop and progress survive. A legal state is returned unchanged (same object).
 */
import {
  EQUIPMENT,
  MASTERY_MAX,
  MAX_REPUTATION,
  RECIPES,
  STAFF_LEVEL_MAX,
  STAFF_MAX,
  STAFF_NAMES,
  STARTING_RECIPES,
  createStaff,
  type SimState,
  type StaffMember,
} from '@nyan-noodle/sim';

const clamp = (v: unknown, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
const level = (v: unknown, min: number, max: number): number => Math.floor(clamp(v, min, max));

const isMember = (v: unknown): v is StaffMember => typeof v === 'object' && v !== null;

function roster(raw: readonly unknown[]): StaffMember[] {
  const ids = new Set<number>();
  return raw
    .filter(isMember)
    .slice(0, STAFF_MAX)
    .map((m, i) => {
      let id = Number.isInteger(m.id) && m.id > 0 && !ids.has(m.id) ? m.id : 1;
      while (ids.has(id)) id += 1;
      ids.add(id);
      const name =
        typeof m.name === 'string' && /^[ -~]{1,12}$/.test(m.name)
          ? m.name
          : (STAFF_NAMES[i] ?? 'Cat');
      return createStaff(id, name, level(m.level, 1, STAFF_LEVEL_MAX));
    });
}

export function sanitizeState(state: SimState): SimState {
  const known = (list: readonly unknown[]) =>
    Object.keys(RECIPES).filter((id) => list.includes(id)) as SimState['menu'][number][];
  const keep = <T>(before: T, after: T): T =>
    JSON.stringify(before) === JSON.stringify(after) ? before : after;
  const legalList = (list: SimState['menu']): SimState['menu'] => {
    const good = list.every((id) => Object.hasOwn(RECIPES, id)) && list.length > 0;
    if (good) return list;
    const rest = known(list);
    return rest.length > 0 ? rest : STARTING_RECIPES;
  };
  const mastery = keep(state.mastery, {
    ...state.mastery,
    ...Object.fromEntries(
      Object.keys(RECIPES).map((id) => [
        id,
        level(state.mastery[id as keyof typeof RECIPES], 0, MASTERY_MAX),
      ]),
    ),
  });
  const equipment = keep(state.equipment, {
    ...state.equipment,
    ...Object.fromEntries(
      EQUIPMENT.map((e) => [e.id, level(state.equipment[e.id], 0, e.maxLevel)]),
    ),
  });
  const members = roster(state.staff.roster);
  const staff = keep(state.staff.roster, members);
  const unlockedRecipes = legalList(state.unlockedRecipes);
  const menu = state.menu.length === 0 ? state.menu : legalList(state.menu);
  const reputation = clamp(state.economy.reputation, 0, MAX_REPUTATION);
  if (
    mastery === state.mastery &&
    equipment === state.equipment &&
    staff === state.staff.roster &&
    unlockedRecipes === state.unlockedRecipes &&
    menu === state.menu &&
    reputation === state.economy.reputation
  )
    return state;
  return {
    ...state,
    mastery,
    equipment,
    staff: { ...state.staff, roster: staff },
    unlockedRecipes,
    menu,
    economy: { ...state.economy, reputation },
  };
}
