// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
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
import { PORTRAIT_A2_SPECS } from '../rig/portraitsA2.mjs';
import { KEEPSAKE_IDS } from './keepsakes.mjs';
import { BOWL_IDS, TOPPING_IDS, INGREDIENT_IDS } from './foodA2.mjs';
import { ICON_IDS, SLICE_IDS, STAMP_IDS } from './uiA2.mjs';

const sha = (rgba) => createHash('sha256').update(rgba).digest('hex');
const frames = new Map(buildAllManifestFrames().map((f) => [f.key, f.image]));
const palette = new Set(Object.values(loadPaletteV2()).map((hex) => hex.toLowerCase()));

// The only hand-authored expectations here are the roster contract itself:
// every new id comes from the manifest tables, which the pixel builders import
// too (and assert against at module load), so drift cannot hide behind a copy.
const ALBUM_IDS = [...A1_BASE_PORTRAIT_IDS, ...A2_PORTRAIT_IDS].sort();
const INGREDIENTS = [...A1_BASE_INGREDIENT_IDS, ...A2_INGREDIENT_IDS].sort();
const KEEPSAKES = A2_KEEPSAKE_IDS;
const ALL_TOPPINGS = [...A1_BASE_TOPPING_IDS, ...A2_TOPPING_IDS];

describe('NN-A2.4 food and UI', () => {
  it('keeps one id table shared by manifest, pixels and tests', () => {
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
