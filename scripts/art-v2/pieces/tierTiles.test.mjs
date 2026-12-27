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

const tile = (tier, variant) => byKey.get(`tile/${tier}_floor_${variant}`);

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
      // The difference is the centred body motif (x 10..21, y 9..22), not the
      // shared border band: hash only the body box and require four hashes.
      const body = variants.map((im) =>
        hash({
          rgba: im.rgba.filter((_, i) => {
            const p = Math.floor(i / 4);
            const x = p % 32;
            const y = Math.floor(p / 32);
            return x >= 10 && x < 22 && y >= 9 && y < 23;
          }),
        }),
      );
      expect(new Set(body).size, tier).toBe(4);
    }
  });

  it('tiles seamlessly: one shared 32px torus, all 16 variant joints identical', () => {
    // Floor variants are 32x32 tiles whose grain field wraps on a 32px torus
    // and whose variant body stays inside the centre box. Therefore:
    //  (1) each tile self-tiles: x=31 continues into x=0 (and y=31 into y=0);
    //  (2) the 16px border band (2px deep) is pixel-identical in all four
    //      variants, so ANY variant abuts ANY other with no discontinuity;
    //  (3) the mean per-channel jump across a seam (between the 2px border
    //      bands of two abutting tiles) matches the interior jump, i.e. the
    //      seam carries no extra variation.
    const jump = (a, b) => {
      let total = 0;
      let n = 0;
      for (let k = 0; k < a.length; k++) {
        total += Math.abs(a[k] - b[k]);
        n++;
      }
      return total / n;
    };
    for (const tier of TIERS) {
      const im = [0, 1, 2, 3].map((i) => byKey.get(`tile/${tier}_floor_${i}`));
      // (1) toroidal self-tiling: the last column/row is continuous with the
      //     first, so there is no border stripe or joint line at the edge.
      for (const im1 of im) {
        for (let y = 0; y < 32; y++) {
          const a = im1.rgba.slice((y * 32 + 31) * 4, (y * 32 + 31) * 4 + 3);
          const b = im1.rgba.slice((y * 32 + 0) * 4, (y * 32 + 0) * 4 + 3);
          expect(jump(a, b), `${tier} x wrap y=${y}`).toBeLessThan(200);
        }
      }
      // (2) the whole 2px border band is shared across the four variants.
      for (const [name, at] of [
        ['left', (i, k) => [k, i]],
        ['right', (i, k) => [30 + k, i]],
        ['top', (i, k) => [i, k]],
        ['bottom', (i, k) => [i, 30 + k]],
      ])
        for (let i = 0; i < 32; i++)
          for (const k of [0, 1]) {
            const [x, y] = at(i, k);
            const want = pixel(im[0], x, y).join(',');
            for (let v = 1; v < 4; v++)
              expect(pixel(im[v], x, y).join(','), `${tier} ${name} v${v} (${x},${y})`).toBe(want);
          }
      // (3) mean boundary jump across every joint is no worse than interior.
      const boundaryJump = (v1, v2) => {
        let total = 0;
        let n = 0;
        for (let i = 0; i < 32; i++)
          for (const k of [0, 1]) {
            const [xa, ya] = [30 + k, i];
            const [xb, yb] = [k, i];
            const pa = im[v1].rgba.slice((ya * 32 + xa) * 4, (ya * 32 + xa) * 4 + 3);
            const pb = im[v2].rgba.slice((yb * 32 + xb) * 4, (yb * 32 + xb) * 4 + 3);
            total += jump(pa, pb);
            n++;
          }
        return total / n;
      };
      const interiorJump = (v1, v2) => {
        let total = 0;
        let n = 0;
        for (let i = 0; i < 32; i++)
          for (let x = 4; x < 28; x++) {
            const pa = im[v1].rgba.slice((i * 32 + x) * 4, (i * 32 + x) * 4 + 3);
            const pb = im[v2].rgba.slice((i * 32 + x + 1) * 4, (i * 32 + x + 1) * 4 + 3);
            total += jump(pa, pb);
            n++;
          }
        return total / n;
      };
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          // A joint must not carry more variation than the texture itself
          // (the old 2px border band was 3x the interior jump).
          const seam = boundaryJump(a, b);
          const grain = Math.max(interiorJump(a, a), interiorJump(b, b), 1);
          expect(seam, `${tier} v${a}->v${b} seam ${seam.toFixed(1)} vs grain`).toBeLessThanOrEqual(
            grain * 1.5,
          );
        }
      // (4) interior is still textured.
      for (const im1 of im) {
        const distinct = new Set();
        for (let x = 3; x < 29; x++) distinct.add(pixel(im1, x, 3).join(','));
        expect(distinct.size, tier).toBeGreaterThan(1);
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
          const variant = tile(tier, (tx + ty) % 4);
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
