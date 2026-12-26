// NN-A2.1 manifest rows. Deliberately independent of manifest.mjs: importing
// back into it would create a circular ESM TDZ on FRAMES. buildA2Frames only
// needs the animation table, which the caller passes in.
// Single source of truth for the A2.1 ids: both the manifest rows and the
// piece builders import these, so a rename can never desynchronise them.
// The four ids are the exact key suffixes pinned by the NN-A2.1 ticket;
// stylebook display names are "Warm Cedar", "Sakura Teahouse",
// "Midnight Izakaya" and "Golden Lantern Hall".
const tile = (key) => ({ key: `tile/${key}`, category: 'tile', w: 32, h: 32, pivot: null });

export const TIER_IDS = ['stall', 'small_shop', 'ramen_bar', 'grand_hall'];
export const REMODEL_THEME_IDS = [
  'warm_cedar',
  'sakura_teahouse',
  'midnight_izakaya',
  'golden_hall',
];

/** @returns {{key:string,category:string,w:number,h:number,pivot:object|null}[]} */
export function buildA2Frames(_anims = {}) {
  void _anims; // accepted for symmetry with future A2 manifest builders
  const out = [];
  for (const tier of TIER_IDS) {
    for (let i = 0; i < 4; i++) out.push(tile(`${tier}_floor_${i}`));
    for (let i = 0; i < 2; i++) out.push(tile(`${tier}_wall_${i}`));
    for (let i = 0; i < 2; i++) out.push(tile(`${tier}_eave_${i}`));
    for (let i = 0; i < 2; i++) out.push(tile(`${tier}_threshold_${i}`));
  }
  for (const theme of REMODEL_THEME_IDS) {
    out.push(tile(`remodel_${theme}_wall`));
    out.push(tile(`remodel_${theme}_eave`));
  }
  for (const theme of REMODEL_THEME_IDS)
    out.push({
      key: `prop/remodel_${theme}_noren`,
      category: 'prop',
      w: 32,
      h: 48,
      pivot: { x: 0.5, y: 1 },
    });
  return out;
}
