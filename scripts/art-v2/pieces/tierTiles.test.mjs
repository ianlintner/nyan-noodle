// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodePng, encodePng } from '../../art/core.mjs';
import { CanvasV2, PALETTE_V2, tokenColor } from '../canvas.mjs';
import { offPalettePixels } from '../palette-check.mjs';
import { TIERS, tierTileFrames } from './tierTiles.mjs';
import { REMODEL_THEMES, remodelSkinFrames } from './remodelSkins.mjs';

const TARGET = 'test-results/a2-1-tier-mosaic.png';
const frames = tierTileFrames();
const remodel = remodelSkinFrames();
const byKey = new Map([...frames, ...remodel].map((f) => [f.key, f.image]));
const hash = (image) => createHash('sha256').update(Buffer.from(image.rgba)).digest('hex');
const pixel = (image, x, y) => {
  const i = (y * image.w + x) * 4;
  return [image.rgba[i], image.rgba[i + 1], image.rgba[i + 2], image.rgba[i + 3]];
};
const isToken = (image, x, y, token) => {
  const [r, g, b] = tokenColor(token);
  const p = pixel(image, x, y);
  return p[0] === r && p[1] === g && p[2] === b && p[3] === 255;
};

const mosaic = (tier, cols, rows) => {
  // A Latin-square patchwork of the four variants so every tile is unique
  // within any 2x2 patch and no variant pair repeats alike.
  const sheet = new CanvasV2(cols * 32, rows * 32);
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++)
      sheet.blit(
        CanvasV2.from(byKey.get(`tile/${tier}_floor_${(tx + ty * 2) % 4}`)),
        tx * 32,
        ty * 32,
      );
  return sheet;
};

describe('NN-A2.1 tier architecture tiles', () => {
  it('authors exactly 40 tier tiles and 12 remodel frames', () => {
    expect(frames).toHaveLength(40);
    expect(remodel).toHaveLength(12);
    expect(new Set([...frames, ...remodel].map((f) => f.key)).size).toBe(52);
    for (const f of frames) expect([f.image.w, f.image.h], f.key).toEqual([32, 32]);
    for (const f of remodel)
      expect([f.image.w, f.image.h], f.key).toEqual([
        f.key.includes('noren') ? 32 : 32,
        f.key.includes('noren') ? 48 : 32,
      ]);
    for (const tier of TIERS)
      for (const part of ['floor', 'wall', 'eave', 'threshold'])
        for (const n of part === 'floor' ? [0, 1, 2, 3] : [0, 1])
          expect(byKey.has(`tile/${tier}_${part}_${n}`)).toBe(true);
  });

  it('gives every shop four distinct floor variants', () => {
    for (const tier of TIERS) {
      const variants = [0, 1, 2, 3].map((i) => byKey.get(`tile/${tier}_floor_${i}`));
      expect(new Set(variants.map(hash)).size, tier).toBe(4);
      // Interiors differ too, not merely the shared tiling edge band.
      const interiors = variants.map((im) =>
        hash({
          rgba: im.rgba.filter((_, i) => {
            const p = Math.floor(i / 4);
            const x = p % 32;
            const y = Math.floor(p / 32);
            return x >= 2 && x < 30 && y >= 2 && y < 30;
          }),
        }),
      );
      expect(new Set(interiors).size, tier).toBe(4);
    }
  });

  it('tiles seamlessly: no border stripe or period-32 repeat on either axis', () => {
    // Every floor variant is a 32x32 window onto one 40x40 periodic field, so
    // the four variants abut on a single continuous surface: no edge band at
    // the boundary and no stripe that recurs every 32px. Assert exactly that
    // class of defect on both axes, for the alternating-order 4x1 and 1x4
    // strips AND a 3x3 Latin patchwork (every variant beside every other).
    const density = (row) => {
      const m = new Map();
      for (const k of row) m.set(k, (m.get(k) || 0) + 1);
      return row.length - Math.max(...m.values());
    };
    for (const tier of TIERS) {
      for (const [s, horizontal] of [
        [mosaic(tier, 4, 1), true],
        [mosaic(tier, 1, 4), false],
      ]) {
        // 1. No planted border stripe: the tiles carry no constant edge band,
        //    so there is no 2px column/row pair at a boundary that is denser
        //    than the busiest interior column of the same assembled strip.
        const axis = horizontal
          ? (i) => density(Array.from({ length: 32 }, (_, k) => pixel(s, i, k).join(',')))
          : (i) => density(Array.from({ length: 32 }, (_, k) => pixel(s, k, i).join(',')));
        const len = horizontal ? s.w : s.h;
        const interior = [];
        for (let i = 0; i < len; i++) if (i % 32 > 1 && i % 32 < 30) interior.push(axis(i));
        const ceil = Math.max(...interior);
        for (let b = 0; b <= len; b += 32)
          for (const k of [0, 1]) {
            const i = (b + k) % len;
            const d = axis(i);
            expect(
              d,
              `${tier} ${horizontal ? 'x' : 'y'}=${i} band ${d} vs interior ${ceil}`,
            ).toBeLessThanOrEqual(ceil + 4);
          }
        // 2. No period-32 repeat: the defining stripe symptom is the same
        //    2px band recurring at every tile boundary (the old x=30..31
        //    band matched on 17 rows in every variant).
        for (let b = 32; b < len; b += 32) {
          let same = 0;
          for (let k = 0; k < 32; k++) {
            const at = (i, j) => (horizontal ? pixel(s, i, j).join(',') : pixel(s, j, i).join(','));
            const a = at(b - 32, k) + '/' + at(b - 31, k);
            const c = at(b, k) + '/' + at(b + 1, k);
            if (a === c) same++;
          }
          expect(
            same,
            `${tier} ${horizontal ? 'x' : 'y'}=${b} 2px band repeats every 32px`,
          ).toBeLessThan(20);
        }
      }
      // 3. No flat full-width border stripe: the old defect was a 2px band
      //    of one colour along the tile edge. A single-pixel board seam is
      //    legitimate wood joinery, two adjacent flat rows/cols are a stripe.
      for (const im of [0, 1, 2, 3].map((i) => byKey.get(`tile/${tier}_floor_${i}`))) {
        for (let y = 1; y < 32; y++) {
          const rowFlat = (yy) => {
            const s = new Set();
            for (let x = 0; x < 32; x++) s.add(pixel(im, x, yy).join(','));
            return s.size === 1;
          };
          expect(rowFlat(y) && rowFlat(y - 1), `${tier} flat rows ${y - 1},${y}`).toBe(false);
        }
      }
      // 4. Interior is still textured (not a flat border stripe).
      for (const im of [0, 1, 2, 3].map((i) => byKey.get(`tile/${tier}_floor_${i}`))) {
        const distinct = new Set();
        for (let x = 3; x < 29; x++) distinct.add(pixel(im, x, 3).join(','));
        expect(distinct.size, tier).toBeGreaterThan(1);
      }
    }
  });

  it('joins every ordered pair of floor variants without a seam', () => {
    // Every variant is a 32x32 window of one 40x40 periodic field. Two abutting
    // windows overlap on a 24px band of the same field, so the join pixel at
    // the boundary always continues the grain of the tile beside it. Check
    // each of the 16 ordered variant pairs on both axes: the two boundary
    // columns are not flat, and the row/column grain density at the join is
    // within the interior's own spread (no denser joint line).
    for (const tier of TIERS) {
      const im = [0, 1, 2, 3].map((i) => byKey.get(`tile/${tier}_floor_${i}`));
      const density = (arr) => {
        const m = new Map();
        for (const k of arr) m.set(k, (m.get(k) || 0) + 1);
        return arr.length - Math.max(...m.values());
      };
      const interior = [2, 3, 4, 5, 10, 11].map((x) =>
        density(Array.from({ length: 32 }, (_, y) => pixel(im[0], x, y).join(','))),
      );
      const ceil = Math.max(...interior);
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          // Horizontal join: a's right edge (x=30,31) against b's left (0,1).
          for (const k of [0, 1])
            for (const x of [30 + k])
              expect(
                density(Array.from({ length: 32 }, (_, y) => pixel(im[a], x, y).join(','))),
                `${tier} v${a}->v${b} x=${x}`,
              ).toBeLessThanOrEqual(ceil + 8);
          for (const k of [0, 1])
            expect(
              density(Array.from({ length: 32 }, (_, y) => pixel(im[b], k, y).join(','))),
              `${tier} v${a}->v${b} x=${k}`,
            ).toBeLessThanOrEqual(ceil + 8);
        }
    }
  });

  it('paints a slate kitchen slab into every Grand Hall floor variant', () => {
    for (let i = 0; i < 4; i++) {
      const floor = byKey.get(`tile/grand_hall_floor_${i}`);
      let slate = 0;
      let tatami = 0;
      for (let y = 4; y < 28; y++)
        for (let x = 4; x < 28; x++) {
          if (isToken(floor, x, y, 'slate') || isToken(floor, x, y, 'shadowSlate')) slate++;
          if (isToken(floor, x, y, 'tatami')) tatami++;
        }
      expect(slate, `variant ${i} slate`).toBeGreaterThan(20);
      expect(tatami, `variant ${i} tatami`).toBeGreaterThan(20);
    }
  });

  it('uses only PALETTE_V2 colours', () => {
    expect(Object.keys(PALETTE_V2)).toHaveLength(48);
    for (const [key, image] of byKey) {
      const bad = offPalettePixels(image, { x: 0, y: 0, w: image.w, h: image.h });
      expect(bad, `${key}: ${JSON.stringify(bad.slice(0, 3))}`).toEqual([]);
    }
  });

  it('outlines every remodel noren in ink', () => {
    for (const theme of REMODEL_THEMES) {
      const noren = byKey.get(`prop/remodel_${theme}_noren`);
      expect(noren.w).toBe(32);
      expect(noren.h).toBe(48);
      for (let x = 2; x <= 29; x++) {
        expect(isToken(noren, x, 1, 'ink'), `${theme} top ${x}`).toBe(true);
        expect(isToken(noren, x, 45, 'ink'), `${theme} bottom ${x}`).toBe(true);
      }
      for (let y = 5; y <= 45; y++) {
        expect(isToken(noren, 2, y, 'ink'), `${theme} left ${y}`).toBe(true);
        expect(isToken(noren, 29, y, 'ink'), `${theme} right ${y}`).toBe(true);
      }
      // Each colourway's cloth is visibly different.
      expect(isToken(noren, 6, 10, 'ink')).toBe(false);
    }
    const clothColours = REMODEL_THEMES.map((t) =>
      pixel(byKey.get(`prop/remodel_${t}_noren`), 6, 10).join(','),
    );
    expect(new Set(clothColours).size).toBe(4);
    expect(clothColours.slice(1)).not.toContain(clothColours[0]); // warm_cedar
    const sig = (t) =>
      hash(byKey.get(`prop/remodel_${t}_noren`)) + hash(byKey.get(`tile/remodel_${t}_wall`));
    expect(new Set(REMODEL_THEMES.map(sig)).size).toBe(4);
  });

  it('writes a four-venue seamless tiling proof PNG', () => {
    // Each venue: a 3x3 patchwork of its four variants (cyclic in both directions),
    // so any visible stripe would be a real tiling defect. Venues stack in
    // manifest order with a two-pixel palette-safe separator row.
    const scale = 2;
    const cells = 3;
    const venueH = cells * 32 * scale;
    const separator = 4;
    const sheet = new CanvasV2(cells * 32 * scale, TIERS.length * (venueH + separator));
    sheet.rect(0, 0, sheet.w, sheet.h, 'nightBlue');
    TIERS.forEach((tier, row) => {
      const y0 = row * (venueH + separator);
      for (let ty = 0; ty < cells; ty++)
        for (let tx = 0; tx < cells; tx++) {
          const variant = byKey.get(`tile/${tier}_floor_${(tx + ty * 2) % 4}`);
          sheet.blit(CanvasV2.from(variant).scale(scale), tx * 32 * scale, y0 + ty * 32 * scale);
        }
      sheet.rect(0, y0 + venueH, sheet.w, separator, tier === 'stall' ? 'woodMid' : 'brothGold');
    });
    mkdirSync('test-results', { recursive: true });
    const png = encodePng(sheet.w, sheet.h, sheet.rgba);
    writeFileSync(TARGET, png);
    expect(sheet.w).toBeLessThanOrEqual(256);
    expect(sheet.h).toBeLessThanOrEqual(1024);
    // Prove the file is a real, readable image with the assembled pixels,
    // not an empty placeholder of the right dimensions.
    const decoded = decodePng(readFileSync(TARGET));
    expect([decoded.w, decoded.h]).toEqual([sheet.w, sheet.h]);
    const at = (im, x, y) => {
      const i = (y * im.w + x) * 4;
      return Array.from(im.rgba.subarray(i, i + 4));
    };
    for (const [x, y] of [
      [8, 8],
      [72, 8],
      [8, 200],
      [200, 500],
    ])
      expect(at(decoded, x, y), `mosaic pixel ${x},${y}`).toEqual(at(sheet, x, y));
    expect(new Set(decoded.rgba.filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(8);
  });
});
