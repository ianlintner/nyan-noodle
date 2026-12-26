// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { encodePng } from '../../art/core.mjs';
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

  it('tiles seamlessly with matching edge bands and no border stripe', () => {
    for (const tier of TIERS) {
      const variants = [0, 1, 2, 3].map((i) => byKey.get(`tile/${tier}_floor_${i}`));
      for (let i = 0; i < 4; i++) {
        const a = variants[i];
        const b = variants[(i + 1) % 4];
        // The last two columns of a match the first two of b, for every row.
        for (let y = 0; y < 32; y++)
          for (let k = 0; k < 2; k++)
            expect(pixel(a, 30 + k, y), `${tier} ${i}->${i + 1} row ${y}`).toEqual(pixel(b, k, y));
        // Vertical seam: bottom two rows of a match top two of b.
        for (let x = 0; x < 32; x++)
          for (let k = 0; k < 2; k++)
            expect(pixel(a, x, 30 + k), `${tier} v${i} row ${x}`).toEqual(pixel(b, x, k));
      }
      // No border stripe: the interior must not be uniform near the edge.
      for (const im of variants) {
        let distinct = new Set();
        for (let x = 3; x < 29; x++) distinct.add(pixel(im, x, 3).join(','));
        expect(distinct.size, tier).toBeGreaterThan(1);
      }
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
    writeFileSync(TARGET, encodePng(sheet.w, sheet.h, sheet.rgba));
    expect(sheet.w).toBeLessThanOrEqual(256);
    expect(sheet.h).toBeLessThanOrEqual(1024);
  });
});
