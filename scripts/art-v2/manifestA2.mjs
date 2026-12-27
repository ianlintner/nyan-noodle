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

// NN-A2.2: 24 distinct furniture/decor pieces = 32 frames (4 animated hero
// props supply 8 extra frames). Kept here so manifest rows and piece tests
// share one authoritative id/size list; the pixels live in pieces/*.mjs.
export const PROP_A2_SPECS = [
  ['bar_counter', 32, 48],
  ['booth', 64, 48],
  ['big_pot', 32, 48],
  ['sink', 32, 48],
  ['steamer', 32, 48],
  ['condiment', 32, 32],
  ['wait_bench', 64, 32],
  ['menu_board', 32, 48],
  ['noren_banner', 64, 32],
  ['sakura_bonsai', 32, 48],
  ['stone_basin', 32, 32],
  ['koi_tank_0', 32, 48],
  ['koi_tank_1', 32, 48],
  ['koi_tank_2', 32, 48],
  ['koi_tank_3', 32, 48],
  ['kotatsu_booth', 64, 48],
  ['lantern_garland', 64, 32],
  ['cushion_table', 64, 32],
  ['maneki_neko_0', 32, 48],
  ['maneki_neko_1', 32, 48],
  ['gold_bell', 32, 32],
  ['lofi_radio_0', 32, 32],
  ['lofi_radio_1', 32, 32],
  ['lofi_radio_2', 32, 32],
  ['sake_barrel', 32, 48],
  ['lantern_stand', 32, 48],
  ['furin_chime_0', 32, 32],
  ['furin_chime_1', 32, 32],
  ['furin_chime_2', 32, 32],
  ['umbrella_stand', 32, 48],
  ['shoji_screen', 64, 48],
  ['cat_shrine', 32, 48],
];

export const ANIMATED_PROP_FRAMES = {
  koi_tank: 4,
  maneki_neko: 2,
  lofi_radio: 3,
  furin_chime: 3,
};

/** @returns {{key:string,category:string,w:number,h:number,pivot:object|null}[]} */
export function buildA2Frames(anims = {}) {
  void anims; // accepted for symmetry; the A2.3 table is owned by animsA2.mjs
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
  // NN-A2.2 appends strictly after the 52 NN-A2.1 rows, so FRAMES[0..275]
  // stay byte-identical to the merged baseline.
  for (const [id, w, h] of PROP_A2_SPECS)
    out.push({ key: `prop/${id}`, category: 'prop', w, h, pivot: { x: 0.5, y: 1 } });
  return out;
}

/**
 * NN-A2.3 appends strictly after the NN-A2.2 rows: 432 cat frames, 2
 * expressions and 11 accessories (9 customer + 2 staff uniform tiers).
 * Kept separate from buildA2Frames() so the NN-A2.2 contract still sees
 * exactly 52 + 32 rows from that builder.
 *
 * Pixels-only scope: client coat/animation wiring is deferred to NN-G5.
 */
export function buildA2Frames3() {
  const out = [];
  const catPivot = { x: 0.5, y: 44 / 48 };
  // Static key tables keep manifest.mjs importable from browser/jsdom tests:
  // importing the pixel builders would pull in node:fs via CanvasV2/palette.
  const A1_COATS = ['tabby', 'grey', 'black', 'white'];
  const coats = [
    ...A1_COATS,
    'sakura',
    'calico',
    'siamese',
    'tuxedo',
    'ragdoll',
    'tortie',
    'cream_bobtail',
    'maneki_vip',
  ];
  const counts = {
    idle: 4,
    walk: 6,
    sit: 3,
    slurp: 6,
    happy: 4,
    sleepy: 4,
    wave: 4,
    cook: 4,
    carry: 4,
    pet: 3,
    nap: 3,
  };
  const accessories = [
    'yuzu_leaf',
    'kabuto',
    'star_pin',
    'glasses',
    'hachimaki',
    'leaf_hood',
    'kitsune_mask',
    'sakura_flower',
    'knit_beanie',
    'uniform_happi',
    'uniform_master',
  ];
  const newAnims = ['wave', 'cook', 'carry', 'pet', 'nap'];
  for (const coat of coats)
    for (const [anim, count] of Object.entries(counts)) {
      // The 4 A1 coats already have the 6 legacy animations in FRAMES[0..222].
      if (A1_COATS.includes(coat) && !newAnims.includes(anim)) continue;
      for (let i = 0; i < count; i++)
        out.push({
          key: `cat/${coat}/${anim}_${i}`,
          category: 'cat',
          w: 32,
          h: 48,
          pivot: { ...catPivot },
        });
    }
  for (const expr of ['love', 'surprised'])
    out.push({ key: `expr/${expr}`, category: 'catOverlay', w: 12, h: 8, pivot: null });
  for (const id of accessories)
    out.push({
      key: `acc/${id}`,
      category: 'catAccessory',
      w: 32,
      h: 48,
      pivot: { ...catPivot },
    });
  return out;
}
