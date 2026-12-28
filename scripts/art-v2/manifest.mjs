// Shared frame table for the v2 atlas pipeline. The single source of truth for
// frame keys, sizes, pivots and page membership; the rig/pieces own the pixels.
import { buildA2Frames, buildA2Frames3, buildA2Frames4, buildA2Frames5 } from './manifestA2.mjs';
const cat = { page: 'cats-0', outlined: true, extruded: false, trimmed: true };
const catOverlay = { page: 'cats-0', outlined: false, extruded: false, trimmed: false };
const catAccessory = { page: 'cats-0', outlined: true, extruded: false, trimmed: true };
const portrait = { page: 'ui-food-0', outlined: true, extruded: false, trimmed: false };
const tile = { page: 'world-0', outlined: false, extruded: true, trimmed: false };
const prop = { page: 'world-0', outlined: true, extruded: false, trimmed: false };
const fx = { page: 'world-0', outlined: false, extruded: false, trimmed: false };
const food = { page: 'ui-food-0', outlined: true, extruded: false, trimmed: false };
const backdrop = { page: 'world-0', outlined: false, extruded: true, trimmed: false };
const icon = { page: 'ui-food-0', outlined: true, extruded: false, trimmed: false };
const ui = { page: 'ui-food-0', outlined: false, extruded: false, trimmed: false };

export const CATEGORIES = {
  cat,
  catOverlay,
  catAccessory,
  portrait,
  tile,
  prop,
  fx,
  backdrop,
  food,
  icon,
  ui,
};

// NN-A2.3 expands this table to 11 animations. The legacy loops below MUST
// iterate A1_ANIMS (not Object.keys(ANIMATIONS)) so FRAMES[0..222] stay frozen.
export const ANIMATIONS = {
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
const A1_ANIMS = ['idle', 'walk', 'sit', 'slurp', 'happy', 'sleepy'];
const SPIKE_ANIMS = ['idle', 'walk', 'slurp'];
const CAT_PIVOT = { x: 0.5, y: 44 / 48 };

const frames = [];
// NN-A0 prefix: indices 0..25 must stay byte-for-byte unchanged.
for (const anim of SPIKE_ANIMS)
  for (let i = 0; i < ANIMATIONS[anim]; i++)
    frames.push({
      key: `cat/tabby/${anim}_${i}`,
      category: 'cat',
      w: 32,
      h: 48,
      pivot: { ...CAT_PIVOT },
    });
for (let i = 0; i < 4; i++)
  frames.push({ key: `tile/cart_floor_${i}`, category: 'tile', w: 32, h: 32, pivot: null });
for (let i = 0; i < 2; i++)
  frames.push({ key: `tile/cart_wall_${i}`, category: 'tile', w: 32, h: 32, pivot: null });
frames.push({
  key: 'prop/lantern_bracket',
  category: 'prop',
  w: 32,
  h: 48,
  pivot: { x: 0.5, y: 1 },
});
frames.push({ key: 'fx/shadow_small', category: 'fx', w: 24, h: 8, pivot: null });
frames.push({ key: 'food/bowl_tonkotsu_counter', category: 'food', w: 64, h: 64, pivot: null });
frames.push({ key: 'food/bowl_tonkotsu_table', category: 'food', w: 24, h: 20, pivot: null });

// NN-A1.1 appended rows: 108 coats/anim, 4 expressions, 4 accessories, 8 portraits.
for (const anim of ['sit', 'happy', 'sleepy'])
  for (let i = 0; i < ANIMATIONS[anim]; i++)
    frames.push({
      key: `cat/tabby/${anim}_${i}`,
      category: 'cat',
      w: 32,
      h: 48,
      pivot: { ...CAT_PIVOT },
    });
for (const coat of ['grey', 'black', 'white'])
  for (const anim of A1_ANIMS)
    for (let i = 0; i < ANIMATIONS[anim]; i++)
      frames.push({
        key: `cat/${coat}/${anim}_${i}`,
        category: 'cat',
        w: 32,
        h: 48,
        pivot: { ...CAT_PIVOT },
      });
for (const expr of ['neutral', 'blink', 'happy', 'sleepy'])
  frames.push({ key: `expr/${expr}`, category: 'catOverlay', w: 12, h: 8, pivot: null });
for (const acc of ['bow', 'scarf', 'bell', 'apron'])
  frames.push({
    key: `acc/${acc}`,
    category: 'catAccessory',
    w: 32,
    h: 48,
    pivot: { ...CAT_PIVOT },
  });
for (const coat of ['tabby', 'grey', 'black', 'white']) {
  frames.push({ key: `portrait/bubble_${coat}`, category: 'portrait', w: 24, h: 24, pivot: null });
  frames.push({ key: `portrait/bust_${coat}`, category: 'portrait', w: 48, h: 48, pivot: null });
}

// NN-A1.2 appended rows: 4 trims, 11 props, 4 alley backdrops, 2 weather FX.
for (const i of [0, 1])
  frames.push({ key: `tile/cart_curb_${i}`, category: 'tile', w: 32, h: 32, pivot: null });
for (const i of [0, 1])
  frames.push({ key: `tile/cart_awning_${i}`, category: 'tile', w: 32, h: 32, pivot: null });
const props = [
  ['counter', 32, 32],
  ['stove', 32, 48],
  ['stool', 32, 32],
  ['table', 32, 32],
  ['noren', 32, 48],
  ['sign', 32, 48],
  ['wall_menu', 32, 32],
  ['plant', 32, 32],
  ['register', 32, 32],
  ['chalkboard_easel', 32, 48],
  ['album_stand', 32, 32],
];
for (const [name, w, h] of props)
  frames.push({
    key: `prop/${name}`,
    category: 'prop',
    w,
    h,
    pivot: { x: 0.5, y: 1 },
  });
for (let i = 0; i < 4; i++)
  frames.push({ key: `backdrop/alley_${i}`, category: 'backdrop', w: 256, h: 128, pivot: null });
frames.push({ key: 'fx/rain_drop', category: 'fx', w: 8, h: 16, pivot: null });
frames.push({ key: 'fx/petal_0', category: 'fx', w: 8, h: 8, pivot: null });

// NN-A1.3 appended rows: 4 vessels, 11 counter/table bowls & toppings, 8 icons.
for (const i of [0, 1, 2])
  frames.push({ key: `food/vessel_pot_${i}`, category: 'food', w: 64, h: 64, pivot: null });
frames.push({ key: 'food/vessel_basket', category: 'food', w: 64, h: 64, pivot: null });
for (const id of ['shoyu_counter', 'miso_counter'])
  frames.push({ key: `food/bowl_${id}`, category: 'food', w: 64, h: 64, pivot: null });
for (const id of ['empty_table', 'shoyu_table', 'miso_table'])
  frames.push({ key: `food/bowl_${id}`, category: 'food', w: 24, h: 20, pivot: null });
for (const id of ['chashu', 'egg', 'nori', 'scallion', 'menma', 'corn'])
  frames.push({ key: `food/top_${id}`, category: 'food', w: 48, h: 48, pivot: null });
for (const id of [
  'noodles',
  'broth_shoyu',
  'broth_miso',
  'broth_tonkotsu',
  'chashu',
  'egg',
  'nori',
  'scallion',
])
  frames.push({ key: `icon/ing_${id}`, category: 'icon', w: 32, h: 32, pivot: null });

// NN-A1.4 appended rows: 10 nine-slices, 19 UI icons, 3 stamps, 1 crest.
const SLICE_SIZES = [
  ['pill_hud', 24, 16],
  ['btn_hero', 24, 24],
  ['btn_cream', 24, 24],
  ['toast_lantern', 24, 24],
  ['bubble_cream', 24, 24],
  ['card_parchment', 32, 32],
  ['sheet_oak', 32, 32],
  ['tray_wood', 24, 24],
  ['modal_frame', 32, 32],
  ['tab_bookmark', 24, 24],
];
for (const [id, w, h] of SLICE_SIZES)
  frames.push({ key: `ui/${id}`, category: 'ui', w, h, pivot: null });
// NN-A1.4 UI icons. These `icon/*` frame names intentionally re-use the G2
// meta icon spellings (`icon/coin`, `icon/heart`, `icon/star`, `icon/flame`,
// `icon/cross`). They live in a DIFFERENT atlas (`ui-food-0` here vs the
// classic shared atlas in apps/game/src/meta/ui.ts), never in the same
// TextureManager, so the overlap is a naming convention, not a collision. The
// v2 food icons live under the `icon/ing_*` prefix and never intersect this set.
for (const id of [
  'coin',
  'star',
  'heart',
  'clock',
  'flame',
  'flow_ember',
  'gear',
  'fullscreen',
  'sound_on',
  'sound_off',
  'check',
  'cross',
  'plus',
  'minus',
  'book_album',
  'blueprint',
  'register',
  'door_noren',
  'sun',
])
  frames.push({ key: `icon/${id}`, category: 'icon', w: 24, h: 24, pivot: null });
for (const id of ['purrfect', 'sold_out', 'goal_met'])
  frames.push({ key: `ui/stamp_${id}`, category: 'ui', w: 72, h: 36, pivot: null });
frames.push({ key: 'ui/crest_title', category: 'ui', w: 256, h: 84, pivot: null });

// NN-A1.5 appended rows: 13 lighting FX (3 soft masks, shadow, steam, coins, hearts).
for (const [id, w, h] of [
  ['light_punch_96', 96, 96],
  ['glow_lantern_96', 96, 96],
  ['glow_stove_64', 64, 64],
  ['shadow_cat', 28, 10],
])
  frames.push({ key: `fx/${id}`, category: 'fx', w, h, pivot: null });
for (let i = 0; i < 3; i++)
  frames.push({ key: `fx/steam_${i}`, category: 'fx', w: 16, h: 16, pivot: null });
for (let i = 0; i < 4; i++)
  frames.push({ key: `fx/coin_${i}`, category: 'fx', w: 16, h: 16, pivot: null });
for (let i = 0; i < 2; i++)
  frames.push({ key: `fx/heart_${i}`, category: 'fx', w: 16, h: 16, pivot: null });

// NN-A2.1 appended rows: 40 tier architecture tiles and 12 remodel colourway frames.
frames.push(...buildA2Frames(ANIMATIONS));
frames.push(...buildA2Frames3());
frames.push(...buildA2Frames4());
// NN-A2.5 appends 12 weather/seasonal FX rows strictly after A2.4.
frames.push(...buildA2Frames5());

/** @type {{ key: string, category: string, w: number, h: number, pivot: {x:number,y:number}|null }[]} */
export const FRAMES = frames;
