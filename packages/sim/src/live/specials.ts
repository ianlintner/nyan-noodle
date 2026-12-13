import type { SpecialId } from './types';

export const SPECIAL_IDS: readonly SpecialId[] = ['extra-chashu', 'cozy-broth', 'regulars-night'];

/** Deterministic daily rotation of the three morning specials (integer hash only). */
export function dealMorningSpecials(
  seed: number,
  day: number,
): readonly [SpecialId, SpecialId, SpecialId] {
  const h = (Math.imul(seed, 0x9e3779b1) + Math.imul(day, 0x85ebca6b)) >>> 0;
  const offset = h % SPECIAL_IDS.length;
  return [
    SPECIAL_IDS[offset] as SpecialId,
    SPECIAL_IDS[(offset + 1) % SPECIAL_IDS.length] as SpecialId,
    SPECIAL_IDS[(offset + 2) % SPECIAL_IDS.length] as SpecialId,
  ];
}
