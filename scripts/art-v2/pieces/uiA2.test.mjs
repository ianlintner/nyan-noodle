// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { FRAMES } from '../manifest.mjs';
import { buildAllManifestFrames } from '../frames.mjs';
import { loadPaletteV2 } from '../palette.mjs';

const sha = (rgba) => createHash('sha256').update(rgba).digest('hex');
const frames = new Map(buildAllManifestFrames().map((f) => [f.key, f.image]));
const palette = new Set(Object.values(loadPaletteV2()).map((hex) => hex.toLowerCase()));

// §6.2 album roster plus the five sim CoatIds: 01+05+09+12+white = 26 pairs.
const ALBUM_IDS = [
  'tabby',
  'calico',
  'siamese',
  'ginger',
  'tuxedo',
  'ragdoll',
  'tortie',
  'scottish_fold',
  'grey',
  'cow_cat',
  'cream_bobtail',
  'black',
  'koi_calico',
  'lucky_bobtail',
  'blossom_munchkin',
  'lofi_maine_coon',
  'hearth_persian',
  'lantern_lynx',
  'sir_pounce',
  'capt_saba',
  'idol_mikan',
  'mayor_whiskerton',
  'kitsune_cat',
  'master_kuro',
  'white',
  'sakura',
];
const INGREDIENTS = [
  'noodles',
  'broth_shoyu',
  'broth_miso',
  'broth_tonkotsu',
  'broth_yuzu',
  'chashu',
  'egg',
  'pork',
  'fish',
  'nori',
  'scallion',
  'chili',
  'menma',
  'corn',
  'yuzu',
  'butter',
];
const KEEPSAKES = [
  'bell',
  'flour_scoop',
  'whistle',
  'petal_jar',
  'sketchbook',
  'chopstick_rest',
  'origami_lantern',
  'tea_whisk',
  'bookmark',
  'coaster',
  'omamori',
  'yarn_ball',
];

describe('NN-A2.4 food and UI', () => {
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
    // The declared roster is exactly the manifest's portrait keys.
    const keys = FRAMES.filter((f) => f.key.startsWith('portrait/')).map((f) => f.key);
    expect(keys).toHaveLength(52);
    for (const id of ALBUM_IDS) {
      expect(keys).toContain(`portrait/bubble_${id}`);
      expect(keys).toContain(`portrait/bust_${id}`);
    }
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

  it('adds 9 topping overlays, 4 new bowls, 14 icons, 2 slices and 3 stamps', () => {
    for (const id of [
      'chashu',
      'egg',
      'nori',
      'scallion',
      'menma',
      'corn',
      'chili',
      'yuzu',
      'naruto',
    ])
      expect(frames.get(`food/top_${id}`)).toBeDefined();
    for (const id of ['yuzu_shio', 'spicy']) {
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
    expect(FRAMES.filter((f) => f.key === 'ui/btn_wood' || f.key === 'ui/slot_dish')).toHaveLength(
      2,
    );
    expect(
      FRAMES.filter((f) => f.key.startsWith('ui/stamp_'))
        .map((f) => f.key)
        .sort(),
    ).toEqual([
      'ui/stamp_festival',
      'ui/stamp_five_star',
      'ui/stamp_goal_met',
      'ui/stamp_new_regular',
      'ui/stamp_purrfect',
      'ui/stamp_sold_out',
    ]);
  });

  it('uses only PALETTE_V2 pixels in every new frame', () => {
    const keys = new Set([
      ...ALBUM_IDS.flatMap((id) => [`portrait/bubble_${id}`, `portrait/bust_${id}`]),
      ...KEEPSAKES.map((id) => `icon/keepsake_${id}`),
      ...INGREDIENTS.map((id) => `icon/ing_${id}`),
      ...['chili', 'yuzu', 'naruto'].map((id) => `food/top_${id}`),
      ...['yuzu_shio', 'spicy'].flatMap((id) => [
        `food/bowl_${id}_counter`,
        `food/bowl_${id}_table`,
      ]),
      'ui/btn_wood',
      'ui/slot_dish',
      ...['new_regular', 'five_star', 'festival'].map((id) => `ui/stamp_${id}`),
      ...[
        'hammer',
        'padlock',
        'gift_box',
        'rain',
        'sakura_wind',
        'lantern_fest',
        'trait_easygoing',
        'trait_picky',
        'trait_impatient',
        'trait_generous',
        'trait_nightowl',
        'trait_spicelover',
        'pip_on',
        'pip_off',
      ].map((id) => `icon/${id}`),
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
