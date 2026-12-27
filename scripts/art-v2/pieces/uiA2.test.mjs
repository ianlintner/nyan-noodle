// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FRAMES } from '../manifest.mjs';
import {
  A1_BASE_PORTRAIT_IDS,
  A1_BASE_INGREDIENT_IDS,
  A1_BASE_STAMP_IDS,
  A1_BASE_TOPPING_IDS,
  A2_PORTRAIT_IDS,
  A2_KEEPSAKE_IDS,
  A2_BOWL_IDS,
  A2_TOPPING_IDS,
  A2_INGREDIENT_IDS,
  A2_ICON_IDS,
  A2_SLICE_IDS,
  A2_STAMP_IDS,
  buildA2Frames4,
} from '../manifestA2.mjs';
import { buildAllManifestFrames } from '../frames.mjs';
import { loadPaletteV2 } from '../palette.mjs';
import { outlineShare } from '../outline.mjs';
import { PORTRAIT_A2_SPECS, clippedEdgePixels } from '../rig/portraitsA2.mjs';
import { CanvasV2 } from '../canvas.mjs';
import { portraitA2Frames } from '../rig/portraitsA2.mjs';
import { uiA2Frames } from './uiA2.mjs';
import { KEEPSAKE_IDS } from './keepsakes.mjs';
import { BOWL_IDS, TOPPING_IDS, INGREDIENT_IDS } from './foodA2.mjs';
import { ICON_IDS, SLICE_IDS, STAMP_IDS } from './uiA2.mjs';

const sha = (rgba) => createHash('sha256').update(rgba).digest('hex');
const frames = new Map(buildAllManifestFrames().map((f) => [f.key, f.image]));
const paletteTokens = loadPaletteV2();
const hasTokenColor = (image, token) => {
  const want = paletteTokens[token]
    .slice(1)
    .match(/../g)
    .map((h) => parseInt(h, 16));
  return Array.from(image.rgba).some((_, i) => want.every((v, k) => image.rgba[i + k] === v));
};
const palette = new Set(Object.values(paletteTokens).map((hex) => hex.toLowerCase()));

// The only hand-authored expectations here are the roster contract itself:
// every new id comes from the manifest tables, which the pixel builders import
// too (and assert against at module load), so drift cannot hide behind a copy.
const ALBUM_IDS = [...A1_BASE_PORTRAIT_IDS, ...A2_PORTRAIT_IDS].sort();
const INGREDIENTS = [...A1_BASE_INGREDIENT_IDS, ...A2_INGREDIENT_IDS].sort();
const KEEPSAKES = A2_KEEPSAKE_IDS;
const ALL_TOPPINGS = [...A1_BASE_TOPPING_IDS, ...A2_TOPPING_IDS];

// Independent expectations transcribed from the card / stylebook, NOT from
// manifestA2.mjs: a coordinated rename in the manifest and builders must fail.
// prettier-ignore
const CARD_PORTRAITS = [
  'calico','siamese','ginger','tuxedo','ragdoll','tortie','scottish_fold','cow_cat',
  'cream_bobtail','sakura','koi_calico','lucky_bobtail','blossom_munchkin',
  'lofi_maine_coon','hearth_persian','lantern_lynx','sir_pounce','capt_saba',
  'idol_mikan','mayor_whiskerton','kitsune_cat','master_kuro',
];
// prettier-ignore
const CARD_ALBUM_BASE = ['tabby', 'grey', 'black', 'white'];
// prettier-ignore
const CARD_KEEPSAKES = [
  'bell','flour_scoop','whistle','petal_jar','sketchbook','chopstick_rest',
  'origami_lantern','tea_whisk','bookmark','coaster','omamori','yarn_ball',
];
// prettier-ignore
const CARD_INGREDIENTS = [
  'noodles','broth_shoyu','broth_miso','broth_yuzu','broth_tonkotsu','pork',
  'egg','fish','chili','scallion','menma','corn','yuzu','butter','chashu','nori',
];
// prettier-ignore
const CARD_TOPPINGS = [
  'chashu','egg','nori','scallion','menma','corn','chili','yuzu','naruto',
];
// prettier-ignore
const CARD_ICONS = [
  'hammer','padlock','gift_box','rain','sakura_wind','lantern_fest',
  'trait_easygoing','trait_picky','trait_impatient','trait_generous',
  'trait_nightowl','trait_spicelover','pip_on','pip_off',
];
// prettier-ignore
const CARD_SLICES = ['btn_wood', 'slot_dish'];
// prettier-ignore
const CARD_STAMPS = ['new_regular', 'five_star', 'festival'];
// prettier-ignore
const CARD_BOWLS = ['yuzu_shio', 'spicy'];

describe('NN-A2.4 food and UI', () => {
  it('keeps one id table shared by manifest, pixels and tests', () => {
    expect(A2_PORTRAIT_IDS).toEqual(CARD_PORTRAITS);
    expect(A1_BASE_PORTRAIT_IDS).toEqual(CARD_ALBUM_BASE);
    expect(A2_KEEPSAKE_IDS).toEqual(CARD_KEEPSAKES);
    expect([...A1_BASE_INGREDIENT_IDS, ...A2_INGREDIENT_IDS].sort()).toEqual(
      [...CARD_INGREDIENTS].sort(),
    );
    expect([...A1_BASE_TOPPING_IDS, ...A2_TOPPING_IDS]).toEqual(CARD_TOPPINGS);
    expect(A2_ICON_IDS).toEqual(CARD_ICONS);
    expect(A2_SLICE_IDS).toEqual(CARD_SLICES);
    expect(A2_STAMP_IDS).toEqual(CARD_STAMPS);
    expect(A2_BOWL_IDS).toEqual(CARD_BOWLS);
    expect(PORTRAIT_A2_SPECS.map((spec) => spec[0])).toEqual(A2_PORTRAIT_IDS);
    expect(KEEPSAKE_IDS).toEqual(A2_KEEPSAKE_IDS);
    expect(BOWL_IDS).toEqual(A2_BOWL_IDS);
    expect(TOPPING_IDS).toEqual(A2_TOPPING_IDS);
    expect(INGREDIENT_IDS).toEqual(A2_INGREDIENT_IDS);
    expect(ICON_IDS).toEqual(A2_ICON_IDS);
    expect(SLICE_IDS).toEqual(A2_SLICE_IDS);
    expect(STAMP_IDS).toEqual(A2_STAMP_IDS);
    // End-to-end: every manifest row built by A2.4 has a pixel builder, and
    // no builder emits a frame the manifest does not declare.
    const manifestKeys = buildA2Frames4()
      .map((f) => f.key)
      .sort();
    const built = [
      ...PORTRAIT_A2_SPECS.flatMap(([id]) => [`portrait/bubble_${id}`, `portrait/bust_${id}`]),
      ...KEEPSAKE_IDS.map((id) => `icon/keepsake_${id}`),
      ...BOWL_IDS.flatMap((id) => [`food/bowl_${id}_counter`, `food/bowl_${id}_table`]),
      ...TOPPING_IDS.map((id) => `food/top_${id}`),
      ...INGREDIENT_IDS.map((id) => `icon/ing_${id}`),
      ...ICON_IDS.map((id) => `icon/${id}`),
      ...SLICE_IDS.map((id) => `ui/${id}`),
      ...STAMP_IDS.map((id) => `ui/stamp_${id}`),
    ].sort();
    expect(built).toEqual(manifestKeys);
    expect(built).toHaveLength(90);
  });

  it('maps all 24 Album cats and 5 sim coats to 26 distinct bubble/bust pairs', () => {
    expect(ALBUM_IDS).toHaveLength(26);
    for (const id of ALBUM_IDS) {
      const bubble = frames.get(`portrait/bubble_${id}`);
      const bust = frames.get(`portrait/bust_${id}`);
      expect(bubble, `portrait/bubble_${id}`).toBeDefined();
      expect(bust, `portrait/bust_${id}`).toBeDefined();
      expect([bubble.w, bubble.h]).toEqual([24, 24]);
      expect([bust.w, bust.h]).toEqual([48, 48]);
      expect(
        bubble.rgba.some((v, i) => i % 4 === 3 && v !== 0),
        id,
      ).toBe(true);
      expect(
        bust.rgba.some((v, i) => i % 4 === 3 && v !== 0),
        id,
      ).toBe(true);
    }
    // Different breeds must never share pixels with each other, in either size.
    const bubbleHashes = ALBUM_IDS.map((id) => sha(frames.get(`portrait/bubble_${id}`).rgba));
    const bustHashes = ALBUM_IDS.map((id) => sha(frames.get(`portrait/bust_${id}`).rgba));
    expect(new Set(bubbleHashes).size).toBe(26);
    expect(new Set(bustHashes).size).toBe(26);
    // The built roster is exactly the ids declared by the manifest tables.
    const expected = ALBUM_IDS.flatMap((id) => [
      `portrait/bubble_${id}`,
      `portrait/bust_${id}`,
    ]).sort();
    expect(
      FRAMES.filter((f) => f.key.startsWith('portrait/'))
        .map((f) => f.key)
        .sort(),
    ).toEqual(expected);
  });

  it('covers all 14 stylebook ingredients plus frozen chashu and nori', () => {
    for (const id of INGREDIENTS) {
      const image = frames.get(`icon/ing_${id}`);
      expect(image, `icon/ing_${id}`).toBeDefined();
      expect([image.w, image.h]).toEqual([32, 32]);
    }
    expect(FRAMES.filter((f) => f.key.startsWith('icon/ing_')).map((f) => f.key)).toHaveLength(16);
  });

  it('renders 12 non-empty keepsakes within 16x16', () => {
    expect(KEEPSAKES).toHaveLength(12);
    for (const id of KEEPSAKES) {
      const image = frames.get(`icon/keepsake_${id}`);
      expect(image, `icon/keepsake_${id}`).toBeDefined();
      expect([image.w, image.h]).toEqual([16, 16]);
      const pixels = image.rgba.filter((_, i) => i % 4 === 3 && _ !== 0).length;
      expect(pixels, id).toBeGreaterThan(30);
    }
  });

  it('declares every topping, bowl, icon, slice and stamp from the shared tables', () => {
    for (const id of ALL_TOPPINGS) expect(frames.get(`food/top_${id}`)).toBeDefined();
    for (const id of A2_BOWL_IDS) {
      expect(frames.get(`food/bowl_${id}_counter`)).toBeDefined();
      expect(frames.get(`food/bowl_${id}_table`)).toBeDefined();
    }
    // Merged base has 19 non-ingredient/non-keepsake icons (NN-FIX's extra
    // icon) + 14 new = 33; the card's literal 32 assumed the 18-icon base.
    expect(
      FRAMES.filter(
        (f) => f.key.startsWith('icon/') && !f.key.includes('ing_') && !f.key.includes('keepsake_'),
      ),
    ).toHaveLength(33);
    expect(
      FRAMES.filter(
        (f) =>
          A2_SLICE_IDS.includes(f.key.slice('ui/'.length)) &&
          f.key.startsWith('ui/') &&
          !f.key.includes('stamp_'),
      ),
    ).toHaveLength(2);
    expect(
      FRAMES.filter((f) => f.key.startsWith('ui/stamp_'))
        .map((f) => f.key.slice('ui/stamp_'.length))
        .sort(),
    ).toEqual([...A1_BASE_STAMP_IDS, ...A2_STAMP_IDS].sort());
  });

  it('gives every new outlined frame a 1px ink perimeter', () => {
    const outlined = [
      ...ALBUM_IDS.flatMap((id) => [`portrait/bubble_${id}`, `portrait/bust_${id}`]),
      ...KEEPSAKES.map((id) => `icon/keepsake_${id}`),
      ...INGREDIENTS.map((id) => `icon/ing_${id}`),
      ...ALL_TOPPINGS.map((id) => `food/top_${id}`),
      ...A2_BOWL_IDS.flatMap((id) => [`food/bowl_${id}_counter`, `food/bowl_${id}_table`]),
      ...A2_ICON_IDS.map((id) => `icon/${id}`),
    ];
    for (const key of outlined) {
      const image = frames.get(key);
      expect(image, key).toBeDefined();
      // inkPerimeter/rim recolour every opaque perimeter pixel to ink.
      expect(outlineShare(image), key).toBe(1);
    }
    const defs = new Map(FRAMES.map((f) => [f.key, f]));
    for (const key of outlined)
      expect(['portrait', 'food', 'icon']).toContain(defs.get(key).category);
  });

  it('draws a true 1px perimeter with no second ink ring', () => {
    const built = [...portraitA2Frames(), ...uiA2Frames()];
    // Literal ink only: charcoalFur is a permitted outline colour but is also
    // a normal fur shade, so it must not count as a second border here.
    const inkHexes = new Set(['ink', 'outline'].map((t) => paletteTokens[t].toLowerCase()));
    const isInk = (c, x, y) => {
      const p = c.at(x, y);
      if (p[3] === 0) return false;
      const hex = '#' + [p[0], p[1], p[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      return inkHexes.has(hex);
    };
    for (const { key, image } of built) {
      if (!key.startsWith('portrait/') && !key.startsWith('icon/')) continue;
      const c = CanvasV2.from(image);
      const solid = (x, y) => c.at(x, y)[3] !== 0;
      for (let y = 0; y < c.h; y++)
        for (let x = 0; x < c.w; x++) {
          if (!solid(x, y) || !isInk(c, x, y)) continue;
          // A double ring would paint ink on the inward neighbour too.
          // For a top-edge pixel, the interior is BELOW, not left/right.
          // Derive it from the single transparent-neighbour direction; skip
          // corner pixels (two transparent sides are both legitimate edges).
          const dirs = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          const outside = dirs.filter(([dx, dy]) => !solid(x + dx, y + dy));
          if (outside.length !== 1) continue;
          const [dx, dy] = outside[0];
          expect(!isInk(c, x - dx, y - dy), `${key} at ${x},${y}`).toBe(true);
        }
    }
  });

  it('never lets a prop crop an ear in either portrait size', () => {
    // Render each VIP with its prop, then with the prop suppressed. The ear
    // band must be byte-identical: props are painted behind the ears and
    // headwear sits entirely above them. This catches the exact class of
    // "gold disc replaces the ear / star overwrites the ear" regressions.
    const vip = ['sir_pounce', 'capt_saba', 'idol_mikan', 'mayor_whiskerton', 'master_kuro'];
    const earBands = (size) =>
      size === 'bust'
        ? [
            [10, 18, 5, 13],
            [30, 38, 5, 13],
          ]
        : [
            [4, 8, 4, 10],
            [16, 21, 4, 10],
          ];
    const framesNow = () => new Map(portraitA2Frames().map((f) => [f.key, f.image]));
    for (const id of vip) {
      const spec = PORTRAIT_A2_SPECS.find((row) => row[0] === id);
      const saved = spec[7];
      const withProp = framesNow();
      spec[7] = 'none';
      const withoutProp = framesNow();
      spec[7] = saved;
      for (const size of ['bubble', 'bust']) {
        const a = CanvasV2.from(withProp.get(`portrait/${size}_${id}`));
        const b = CanvasV2.from(withoutProp.get(`portrait/${size}_${id}`));
        for (const [x0, x1, y0, y1] of earBands(size))
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++)
              expect([x, y, ...a.at(x, y)], `${size}_${id} ear pixel ${x},${y}`).toEqual([
                x,
                y,
                ...b.at(x, y),
              ]);
      }
      // The prop itself must still be present somewhere outside the ear band.
      if (id === 'sir_pounce')
        expect(hasTokenColor(withProp.get('portrait/bust_sir_pounce'), 'norenIndigo')).toBe(true);
      if (id === 'master_kuro')
        expect(hasTokenColor(withProp.get('portrait/bust_master_kuro'), 'steamWhite')).toBe(true);
    }
  });

  it('pins the VIP roster and cues against the stylebook text', () => {
    // Coordinated renames of manifest + test literal must still fail: the
    // stylebook is an external, hand-authored source of truth.
    const md = readFileSync(
      new URL('../../../docs/stylebook/chapters/01-game-design.md', import.meta.url),
      'utf8',
    );
    for (const [name, cue] of [
      ['Sir Pounce-a-Lot', 'Monocle + Notebook'],
      ['Captain Saba', 'Rain Hat'],
      ['Idol Kitty Mikan', 'Star Pin + Scarf'],
      ['Mayor Whiskerton', 'Top Hat'],
      ['Master Kuro-sensei', 'Chef Coat'],
    ])
      expect(md, `${name} / ${cue}`).toContain(`**${name}** |`);
    expect(md, 'Ragdoll + Monocle + Notebook').toContain('Ragdoll + Monocle + Notebook');
    // The rendered Sir Pounce carries both cues: gold monocle + indigo book.
    const pounce = new Map(portraitA2Frames().map((f) => [f.key, f.image])).get(
      'portrait/bust_sir_pounce',
    );
    expect(hasTokenColor(pounce, 'brothGold'), 'monocle gold').toBe(true);
    expect(hasTokenColor(pounce, 'norenIndigo'), 'notebook indigo').toBe(true);
  });

  it('keeps every prop and wax stamp fully inside its canvas', () => {
    for (const { key, image } of [...portraitA2Frames(), ...uiA2Frames()]) {
      if (!key.startsWith('portrait/') && !key.startsWith('ui/stamp_')) continue;
      const c = CanvasV2.from(image);
      // The card's bubble/bust canvases are fully framed; a crop would leave
      // opaque pixels touching the outermost row or column.
      expect(clippedEdgePixels(c), key).toBe(0);
    }
    // Explicitly guard the five VIP props that previously clipped.
    for (const id of [
      'capt_saba',
      'idol_mikan',
      'mayor_whiskerton',
      'sir_pounce',
      'master_kuro',
      'lofi_maine_coon',
    ])
      for (const size of ['bubble', 'bust'])
        expect(frames.get(`portrait/${size}_${id}`), `${size}_${id}`).toBeDefined();
  });

  it('uses only PALETTE_V2 pixels in every new frame', () => {
    const keys = new Set([
      ...ALBUM_IDS.flatMap((id) => [`portrait/bubble_${id}`, `portrait/bust_${id}`]),
      ...KEEPSAKES.map((id) => `icon/keepsake_${id}`),
      ...INGREDIENTS.map((id) => `icon/ing_${id}`),
      ...A2_TOPPING_IDS.map((id) => `food/top_${id}`),
      ...A2_BOWL_IDS.flatMap((id) => [`food/bowl_${id}_counter`, `food/bowl_${id}_table`]),
      ...A2_SLICE_IDS.map((id) => `ui/${id}`),
      ...A2_STAMP_IDS.map((id) => `ui/stamp_${id}`),
      ...A2_ICON_IDS.map((id) => `icon/${id}`),
    ]);
    let checked = 0;
    const bad = [];
    for (const key of keys) {
      const image = frames.get(key);
      expect(image, key).toBeDefined();
      for (let i = 0; i < image.rgba.length; i += 4) {
        if (image.rgba[i + 3] === 0) continue;
        const hex =
          '#' +
          [image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('');
        if (!palette.has(hex) && bad.length < 5) bad.push(`${key}/${i / 4}=${hex}`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10000);
    expect(bad).toEqual([]);
  });
});
