// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { tabbyFrames } from './tabby.mjs';
import { coatFrames } from './coats.mjs';
import { expressionFrames, stampExpression } from './expressions.mjs';
import { accessoryFrames } from './accessories.mjs';
import { portraitFrames } from './portraits.mjs';
import { PALETTE_MAP, drawTail, drawEars, headY } from './layers.mjs';
import { CanvasV2, PALETTE_V2 } from '../canvas.mjs';
import { MANIFEST } from '../build.mjs';
import { packPage } from '../pack-atlas.mjs';
import { FRAMES } from '../manifest.mjs';
import { validateAtlasV2 } from '../validate.mjs';

const rgbaHex = (image, x, y) => {
  const i = (y * image.w + x) * 4;
  return `#${[image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
};

/** Count 4-connected opaque components: every cat must be one silhouette. */
const opaqueComponents = (image) => {
  const seen = new Uint8Array(image.w * image.h);
  let components = 0;
  for (let y = 0; y < image.h; y++)
    for (let x = 0; x < image.w; x++) {
      const start = y * image.w + x;
      if (seen[start] || image.rgba[start * 4 + 3] === 0) continue;
      components++;
      const queue = [start];
      seen[start] = 1;
      while (queue.length) {
        const i = queue.pop();
        const cx = i % image.w;
        const cy = Math.floor(i / image.w);
        for (const [nx, ny] of [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= image.w || ny >= image.h) continue;
          const n = ny * image.w + nx;
          if (seen[n] || image.rgba[n * 4 + 3] === 0) continue;
          seen[n] = 1;
          queue.push(n);
        }
      }
    }
  return components;
};

const goldEarPixels = (image) => {
  const pixels = [];
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < image.w; x++)
      if (rgbaHex(image, x, y) === PALETTE_V2.lanternYellow) pixels.push([x, y]);
  return pixels;
};

describe('cat rig v2', () => {
  it('keeps the 16 NN-A0 tabby frames and adds 92 coat/anim frames', () => {
    expect(tabbyFrames()).toHaveLength(16);
    expect(coatFrames()).toHaveLength(92);
    const all = [...tabbyFrames(), ...coatFrames()];
    expect(all).toHaveLength(108);
    for (const coat of ['tabby', 'grey', 'black', 'white']) {
      const frames = all.filter((f) => f.key.startsWith(`cat/${coat}/`));
      expect(frames).toHaveLength(27);
      for (const anim of ['idle', 'walk', 'sit', 'slurp', 'happy', 'sleepy'])
        expect(frames.filter((f) => f.key.includes(`/${anim}_`)).length).toBeGreaterThan(0);
    }
    for (const { key, image } of all) {
      expect([image.w, image.h], key).toEqual([32, 48]);
      const opaqueX = [];
      for (let y = 0; y < image.h; y++)
        for (let x = 0; x < image.w; x++)
          if (image.rgba[(y * image.w + x) * 4 + 3]) opaqueX.push(x);
      expect(Math.min(...opaqueX), key).toBeGreaterThanOrEqual(1);
      expect(Math.max(...opaqueX), key).toBeLessThanOrEqual(30);
    }
  });

  it('exposes 5 distinct tail shapes and 3 distinct ear shapes', () => {
    expect(Object.keys(PALETTE_MAP)).toEqual(['tabby', 'grey', 'black', 'white']);
    expect(PALETTE_MAP.black.eye).toBe('brothGold');
    expect(PALETTE_MAP.black.earInner).toBe('charcoalFur');
    const draw = (layer, shape) => {
      const c = new CanvasV2(32, 48);
      layer(c, 'idle', 0, PALETTE_MAP.tabby, shape);
      return Buffer.from(c.rgba).toString('hex');
    };
    const tails = [0, 1, 2, 3, 4].map((shape) => draw(drawTail, shape));
    const ears = [0, 1, 2].map((shape) => draw(drawEars, shape));
    expect(new Set(tails).size).toBe(5);
    expect(new Set(ears).size).toBe(3);
  });

  it('keeps every cat a single silhouette, with black ear wedges attached and moving', () => {
    const all = [...tabbyFrames(), ...coatFrames()];
    for (const { key, image } of all) expect(opaqueComponents(image), key).toBe(1);

    const byKey = new Map(all.map((f) => [f.key, f.image]));
    const black = [...byKey.keys()].filter((key) => key.startsWith('cat/black/'));
    expect(black).toHaveLength(27);
    for (const key of black) {
      const wedge = goldEarPixels(byKey.get(key));
      expect(wedge.length, key).toBeGreaterThanOrEqual(2);
      // The wedge must sit on drawn ear pixels, not float above the head:
      // each gold pixel has an opaque fur/outline neighbour at the same y.
      const image = byKey.get(key);
      for (const [x, y] of wedge) {
        const neighbour =
          (x > 0 && rgbaHex(image, x - 1, y) !== '#000000') ||
          (x < image.w - 1 && rgbaHex(image, x + 1, y) !== '#000000');
        expect(neighbour, `${key} at ${x},${y}`).toBe(true);
      }
    }
    const slurpTop = (frame) =>
      Math.min(...goldEarPixels(byKey.get(`cat/black/slurp_${frame}`)).map((p) => p[1]));
    expect(slurpTop(1)).toBe(slurpTop(0) + 1);
    // Wide-ear shape: wedges sit inside the ears at x=9 and x=15 (anchor 16).
    expect(goldEarPixels(byKey.get('cat/black/idle_0'))).toEqual([
      [9, 7],
      [15, 7],
    ]);
    expect(goldEarPixels(byKey.get('cat/black/slurp_0'))).toEqual([
      [9, 9],
      [15, 9],
    ]);
    // Walk ears are anchored at x=14, so the wedge moves left with them.
    expect(goldEarPixels(byKey.get('cat/black/walk_0'))).toEqual([
      [7, 10],
      [13, 10],
    ]);
  });

  it('draws distinct black face pixels with charcoalFur rim and brothGold eyes', () => {
    const frame = coatFrames().find((f) => f.key === 'cat/black/idle_0').image;
    const colors = new Set();
    for (let y = 0; y < 30; y++) for (let x = 7; x < 26; x++) colors.add(rgbaHex(frame, x, y));
    expect(colors.size).toBeGreaterThan(3);
    expect(colors).toContain(PALETTE_V2.charcoalFur);
    expect(colors).toContain(PALETTE_V2.brothGold);
    expect(PALETTE_V2.brothGold).not.toBe(PALETTE_V2.charcoalFur);
    const ear = coatFrames().find((f) => f.key === 'cat/black/sit_0').image;
    const earColors = new Set();
    for (let y = 5; y < 14; y++) for (let x = 6; x < 26; x++) earColors.add(rgbaHex(ear, x, y));
    expect(earColors).toContain(PALETTE_V2.charcoalFur);
    expect(earColors).toContain(PALETTE_V2.ink);
    expect(rgbaHex(frame, 12, headY('idle', 0) + 6)).toBe(PALETTE_V2.brothGold);
  });

  it('has 6 expressions, 3 A1 customer accessories + 1 apron and 8 A1 portraits', () => {
    const expressions = expressionFrames();
    expect(expressions.map((f) => f.key)).toEqual([
      'expr/neutral',
      'expr/blink',
      'expr/happy',
      'expr/sleepy',
      'expr/love',
      'expr/surprised',
    ]);
    for (const { image } of expressions) expect([image.w, image.h]).toEqual([12, 8]);
    expect(stampExpression(new CanvasV2(12, 8), 'blink').at(1, 2)[3]).toBe(255);
    expect(accessoryFrames().map((f) => f.key)).toEqual([
      'acc/bow',
      'acc/scarf',
      'acc/bell',
      'acc/apron',
    ]);
    for (const { image } of accessoryFrames()) expect([image.w, image.h]).toEqual([32, 48]);
    const portraits = portraitFrames();
    expect(portraits).toHaveLength(8);
    for (const { key, image } of portraits.filter((f) => f.key.startsWith('portrait/bubble_'))) {
      expect(key).toMatch(/^portrait\/bubble_/);
      expect([image.w, image.h]).toEqual([24, 24]);
    }
    for (const { key, image } of portraits.filter((f) => f.key.startsWith('portrait/bust_'))) {
      expect(key).toMatch(/^portrait\/bust_/);
      expect([image.w, image.h]).toEqual([48, 48]);
    }
  });

  // Packs every coat's frames once per animation: several seconds of pure CPU.
  it('is covered by the static validation rule for sit/happy/sleepy on every coat', () => {
    for (const coat of ['tabby', 'grey', 'black', 'white'])
      for (const anim of ['sit', 'happy', 'sleepy']) {
        const frames = [...tabbyFrames(), ...coatFrames()];
        const group = frames.filter((f) => f.key.startsWith(`cat/${coat}/${anim}_`));
        const dup = group[1].key;
        const source = group[0];
        // Project the SHIPPED manifest down to this group so the test still
        // exercises real manifest entries (not a hand-built substitute).
        const shipped = FRAMES.filter((f) => f.key.startsWith(`cat/${coat}/${anim}_`));
        expect(
          shipped.map((f) => f.key),
          `${coat}/${anim}`,
        ).toEqual(group.map((f) => f.key));
        expect(
          shipped.every((f) => f.category === 'cat'),
          `${coat}/${anim}`,
        ).toBe(true);
        const manifest = {
          FRAMES: shipped,
          CATEGORIES: MANIFEST.CATEGORIES,
          ANIMATIONS: { [anim]: MANIFEST.ANIMATIONS[anim] },
        };
        const packed = packPage(
          'cats-0',
          group.map((f) => (f.key === dup ? { ...f, image: source.image } : f)),
          manifest,
        );
        const pages = [{ name: 'cats-0', image: packed.image, json: packed.json }];
        const errors = validateAtlasV2(pages, manifest).filter((e) =>
          e.startsWith(`${dup}: static:`),
        );
        expect(errors, `${dup}`).toHaveLength(1);
        expect(FRAMES.some((d) => d.key === dup)).toBe(true);
      }
  }, 30_000);
});
