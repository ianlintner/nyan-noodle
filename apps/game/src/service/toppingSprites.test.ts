import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hintCopy } from './hint';
import { serviceLayout, stageBar, stageVessels, toppingRowY } from './layout';
import { bowlFrame, TOPPING_ART } from './toppingArt';

const atlasFrames = new Set(
  Object.keys(
    JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/game/public/assets/nyan-atlas.json'), 'utf8'),
    ).frames as Record<string, unknown>,
  ),
);

describe('topping sprite mapping', () => {
  it('maps every sim topping id to a verified atlas frame and one-word label', () => {
    for (const id of ['chashu', 'egg', 'nori', 'scallion', 'menma', 'corn'] as const) {
      expect(TOPPING_ART[id]?.label).toMatch(/^[A-Z][a-z]+$/);
      expect(TOPPING_ART[id]?.frame).toContain('/');
      expect(atlasFrames.has(TOPPING_ART[id]!.frame), `${id} frame exists in atlas`).toBe(true);
    }
    // Labels stay unique even where frames are reused, so the six ids remain legible.
    expect(new Set(Object.values(TOPPING_ART).map((a) => a.label)).size).toBe(6);
    expect(TOPPING_ART.menma?.frame).toBe('topping/naruto');
    expect(TOPPING_ART.corn?.frame).toBe('ingredient/broth');
  });

  it('uses recipe bowls only, with a shoyu fallback', () => {
    for (const id of ['empty', 'shoyu', 'miso', 'tonkotsu', 'spicy']) {
      expect(bowlFrame(id)).toBe(`food/bowl_${id}`);
      expect(atlasFrames.has(bowlFrame(id))).toBe(true);
    }
    expect(bowlFrame('unknown')).toBe('food/bowl_shoyu');
    expect(atlasFrames.has(bowlFrame('shoyu'))).toBe(true);
  });

  it('derives footer copy from the required count and orientation', () => {
    expect(hintCopy(false, 2)).toContain('1-2 toppings');
    expect(hintCopy(true, 4)).toContain('1-4 toppings');
    expect(hintCopy(true, 3)).toContain('Tap pot');
    expect(hintCopy(true, 3)).toContain('Tap Serve');
    expect(hintCopy(false, 3)).not.toContain('Tap pot');
  });
});

describe('toppingRowY', () => {
  it('keeps both name lines inside the cooking panel in either orientation', () => {
    for (const portrait of [false, true]) {
      const { cooking } = serviceLayout(portrait);
      const bowlY = stageVessels(cooking, stageBar(cooking)).pot.y + 20;
      const y = toppingRowY(bowlY, cooking);
      // The lower name starts 18 px under the icon's middle and its glyphs are 8 px tall.
      expect(y + 18 + 8, portrait ? 'portrait' : 'landscape').toBeLessThan(cooking.y + cooking.h);
      expect(y).toBeGreaterThan(bowlY + 38);
    }
  });
});
