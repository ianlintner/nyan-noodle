// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodePng } from '../art/core.mjs';
import { buildSpike } from './spike.mjs';
import { tabbyFrames } from './rig/tabby.mjs';
import { bowlFrames } from './pieces/bowl.mjs';
import { cartFrames } from './pieces/cartCorner.mjs';
import { offPalettePixels } from './palette-check.mjs';
import { outlineShare } from './outline.mjs';

const OUTLINED = /^(cat|food|prop)\//;
const ALL = [...tabbyFrames(), ...bowlFrames(), ...cartFrames()];

let cachedSpike;
const spike = () => (cachedSpike ??= buildSpike());

function sizeFor(key) {
  if (key.startsWith('cat/tabby/')) return [32, 48];
  if (key.startsWith('tile/cart_floor')) return [32, 32];
  if (key.startsWith('tile/cart_wall')) return [32, 32];
  if (key === 'prop/lantern_bracket') return [32, 48];
  if (key === 'fx/shadow_small') return [24, 8];
  if (key === 'food/bowl_tonkotsu_counter') return [64, 64];
  return [24, 20];
}

describe('frame table', () => {
  it('has every key and size, on-palette, with outlines', () => {
    expect(ALL).toHaveLength(26);
    for (const { key, image } of ALL) {
      const [w, h] = sizeFor(key);
      expect([image.w, image.h], key).toEqual([w, h]);
      expect(offPalettePixels(image), key).toEqual([]);
      if (OUTLINED.test(key)) expect(outlineShare(image), key).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('gives each cat animation consecutive frames that differ', () => {
    for (const anim of ['idle', 'walk', 'slurp']) {
      const frames = ALL.filter((f) => f.key.startsWith(`cat/tabby/${anim}_`));
      expect(frames).toHaveLength(anim === 'idle' ? 4 : 6);
      for (let i = 1; i < frames.length; i++)
        expect(
          Buffer.compare(Buffer.from(frames[i].image.rgba), Buffer.from(frames[i - 1].image.rgba)),
          `${anim} ${i}`,
        ).not.toBe(0);
    }
  });
});

describe('spike outputs', () => {
  // buildSpike() has no cache; render once and share the outputs so the other
  // two checks do not each rebuild every spike still. It renders every demo
  // frame, so it takes several seconds on a slow runner (hence the timeouts).
  it('is deterministic across two builds', () => {
    const a = buildSpike();
    const b = buildSpike();
    expect([...a.keys()].sort()).toEqual([...b.keys()].sort());
    for (const [path, buf] of a) expect(Buffer.compare(buf, b.get(path)), path).toBe(0);
  }, 30_000);

  it('emits the piece sheets and two correctly sized stills', () => {
    const out = spike();
    expect(decodePng(out.get('docs/art/spike/pieces/cat-tabby.png'))).toMatchObject({
      w: 512,
      h: 48,
    });
    expect(decodePng(out.get('docs/art/spike/pieces/cart-corner.png'))).toMatchObject({
      w: 240,
      h: 48,
    });
    expect(decodePng(out.get('docs/art/spike/spike-cart-390.png'))).toMatchObject({
      w: 1170,
      h: 2532,
    });
    expect(decodePng(out.get('docs/art/spike/spike-cart-1920.png'))).toMatchObject({
      w: 1920,
      h: 1080,
    });
  }, 30_000);

  it('has no off-palette pixels in any piece sheet', () => {
    for (const [path, buf] of spike()) {
      if (!path.startsWith('docs/art/spike/pieces/')) continue;
      expect(offPalettePixels(decodePng(buf)), path).toEqual([]);
    }
  }, 30_000);
});
