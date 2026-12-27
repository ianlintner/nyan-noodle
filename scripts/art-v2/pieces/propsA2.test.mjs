// @vitest-environment node
// NN-A2.2 proof: the complete 36-piece catalogue, strict palette + 1px ink
// rims, and pixel-level motion in every animated prop (including wrap).
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { FRAMES } from '../manifest.mjs';
import { ANIMATED_PROP_FRAMES, PROP_A2_SPECS, buildA2Frames } from '../manifestA2.mjs';
import { buildAllManifestFrames } from '../frames.mjs';
import { PALETTE_V2, tokenColor } from '../canvas.mjs';
import { offPalettePixels } from '../palette-check.mjs';
import { outlineShare, perimeter, pixelHex } from '../outline.mjs';
import { shopPropFrames } from './shopProps.mjs';
import { decorPropFrames } from './decorProps.mjs';

const CORE_PROPS = [
  'lantern_bracket',
  'counter',
  'stove',
  'stool',
  'table',
  'noren',
  'sign',
  'wall_menu',
  'plant',
  'register',
  'chalkboard_easel',
  'album_stand',
];
const set = (ids) => new Set(ids);
const pieceId = (id) => id.replace(/_\d+$/, '');
const pieces = [...shopPropFrames(), ...decorPropFrames()];
const byKey = new Map(pieces.map((f) => [f.key, f.image]));
const all = new Map(buildAllManifestFrames().map((f) => [f.key, f.image]));
const hash = (image) => createHash('sha256').update(Buffer.from(image.rgba)).digest('hex');
const isInk = (image, x, y) => {
  const i = (y * image.w + x) * 4;
  const [r, g, b] = tokenColor('ink');
  return image.rgba[i] === r && image.rgba[i + 1] === g && image.rgba[i + 2] === b;
};

describe('NN-A2.2 36-piece furniture catalogue', () => {
  it('declares 24 new pieces = 32 prop frames after the frozen prefix', () => {
    expect(PROP_A2_SPECS).toHaveLength(32);
    expect(set(PROP_A2_SPECS.map(([id]) => pieceId(id))).size).toBe(24);
    const a2 = buildA2Frames();
    expect(a2).toHaveLength(52 + 32);
    expect(a2.slice(52).map((f) => f.key)).toEqual(PROP_A2_SPECS.map(([id]) => `prop/${id}`));
    expect(FRAMES.slice(276).map((f) => f.key)).toEqual(a2.slice(52).map((f) => f.key));
    expect(pieces).toHaveLength(32);
    expect(set(pieces.map((f) => f.key)).size).toBe(32);
    for (const [id, w, h] of PROP_A2_SPECS) {
      const def = FRAMES.find((f) => f.key === `prop/${id}`);
      expect(def, id).toMatchObject({ category: 'prop', w, h, pivot: { x: 0.5, y: 1 } });
      expect([byKey.get(`prop/${id}`).w, byKey.get(`prop/${id}`).h], id).toEqual([w, h]);
    }
  });

  it('reaches 36 distinct pieces across the five decor sets', () => {
    const distinct = (ids) => set(ids.map(pieceId));
    const catalogue = new Set([...CORE_PROPS, ...distinct(PROP_A2_SPECS.map(([id]) => id))]);
    expect(catalogue.size).toBe(36);
    for (const id of CORE_PROPS) expect(all.has(`prop/${id}`), id).toBe(true);
    // Every listed piece is present in the committed built frame set.
    for (const [id] of PROP_A2_SPECS) expect(all.has(`prop/${id}`), id).toBe(true);
    // Five themed sets, each with at least one new or existing anchor piece.
    const sets = {
      izakaya: ['lantern_bracket', 'bar_counter', 'menu_board', 'noren_banner'],
      zen: ['plant', 'sakura_bonsai', 'stone_basin', 'koi_tank_0'],
      hearth: ['booth', 'big_pot', 'kotatsu_booth', 'lantern_garland', 'cushion_table'],
      lucky: ['chalkboard_easel', 'maneki_neko_0', 'gold_bell'],
      lofi: ['stool', 'table', 'lofi_radio_0'],
    };
    for (const [name, ids] of Object.entries(sets))
      for (const id of ids) expect(all.has(`prop/${id}`), `${name}/${id}`).toBe(true);
  });

  it('uses only PALETTE_V2 pixels and a 1px ink perimeter on all 32 frames', () => {
    expect(Object.keys(PALETTE_V2)).toHaveLength(48);
    for (const [key, image] of byKey) {
      const bad = offPalettePixels(image, { x: 0, y: 0, w: image.w, h: image.h });
      expect(bad, `${key}: ${JSON.stringify(bad.slice(0, 3))}`).toEqual([]);
      expect(outlineShare(image), key).toBe(1);
      const rim = perimeter(image);
      expect(rim.length, key).toBeGreaterThan(8);
      for (const p of rim)
        expect(
          isInk(image, p.x, p.y),
          `${key} rim (${p.x},${p.y})=${pixelHex(image.rgba, p.i)}`,
        ).toBe(true);
    }
  });

  it('keeps every hero prop distinct across consecutive frames and wrap-around', () => {
    for (const [name, count] of Object.entries(ANIMATED_PROP_FRAMES)) {
      const frames = Array.from({ length: count }, (_, i) => byKey.get(`prop/${name}_${i}`));
      expect(new Set(frames.map(hash)).size, name).toBe(count);
      for (let i = 0; i < count; i++) {
        const a = frames[i];
        const b = frames[(i + 1) % count];
        expect(hash(a), `${name} ${i} vs ${(i + 1) % count}`).not.toBe(hash(b));
      }
    }
  });

  it('uses real motion, not a recolour, inside the four animated loops', () => {
    // Compare only non-ink body pixels: a single repainted pixel is a loop,
    // but hero props must move a meaningful cluster (fish, paw, reel, slip).
    for (const [name, count] of Object.entries(ANIMATED_PROP_FRAMES)) {
      for (let i = 0; i < count; i++) {
        const a = byKey.get(`prop/${name}_${i}`);
        const b = byKey.get(`prop/${name}_${(i + 1) % count}`);
        let moved = 0;
        for (let y = 0; y < a.h; y++)
          for (let x = 0; x < a.w; x++) {
            const j = (y * a.w + x) * 4;
            if (a.rgba[j + 3] === 0 || b.rgba[j + 3] === 0) continue;
            if (isInk(a, x, y) && isInk(b, x, y)) continue;
            if (
              a.rgba[j] !== b.rgba[j] ||
              a.rgba[j + 1] !== b.rgba[j + 1] ||
              a.rgba[j + 2] !== b.rgba[j + 2]
            )
              moved++;
          }
        expect(moved, `${name} ${i} -> ${(i + 1) % count}`).toBeGreaterThan(2);
      }
    }
  });
});
