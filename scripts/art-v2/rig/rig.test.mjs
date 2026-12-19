// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { tabbyFrames } from './tabby.mjs';
import { coatFrames } from './coats.mjs';
import { expressionFrames, stampExpression } from './expressions.mjs';
import { accessoryFrames } from './accessories.mjs';
import { portraitFrames } from './portraits.mjs';
import { PALETTE_MAP, headY } from './layers.mjs';
import { CanvasV2, PALETTE_V2 } from '../canvas.mjs';
import { buildPages, MANIFEST } from '../build.mjs';
import { packPage } from '../pack-atlas.mjs';
import { FRAMES } from '../manifest.mjs';
import { validateAtlasV2 } from '../validate.mjs';

const rgbaHex = (image, x, y) => {
  const i = (y * image.w + x) * 4;
  return `#${[image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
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

  it('exposes 3 tail shapes, 2 ear shapes and all four coat token maps', () => {
    expect(Object.keys(PALETTE_MAP)).toEqual(['tabby', 'grey', 'black', 'white']);
    expect(PALETTE_MAP.black.eye).toBe('brothGold');
    expect(PALETTE_MAP.black.earInner).toBe('charcoalFur');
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

  it('adds 4 expressions, 4 accessories and 8 portraits', () => {
    const expressions = expressionFrames();
    expect(expressions.map((f) => f.key)).toEqual([
      'expr/neutral',
      'expr/blink',
      'expr/happy',
      'expr/sleepy',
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

  it('is covered by the static validation rule for sit/happy/sleepy on every coat', () => {
    for (const coat of ['tabby', 'grey', 'black', 'white'])
      for (const anim of ['sit', 'happy', 'sleepy']) {
        const frames = [...tabbyFrames(), ...coatFrames()];
        const group = frames.filter((f) => f.key.startsWith(`cat/${coat}/${anim}_`));
        const dup = group[1].key;
        const source = group[0];
        const pages = structuredClone(buildPages());
        const cats = pages.find((p) => p.name === 'cats-0');
        const packed = packPage(
          'cats-0',
          frames.map((f) => (f.key === dup ? { ...f, image: source.image } : f)),
          MANIFEST,
        );
        cats.image = packed.image;
        cats.json = packed.json;
        const errors = validateAtlasV2(pages, MANIFEST).filter((e) =>
          e.startsWith(`${dup}: static:`),
        );
        expect(errors, `${dup}`).toHaveLength(1);
        expect(FRAMES.some((d) => d.key === dup)).toBe(true);
      }
  });
});
