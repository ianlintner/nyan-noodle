import { describe, expect, it } from 'vitest';
import { hintCopy } from './hint';
import { bowlFrame, TOPPING_ART } from './toppingArt';

describe('topping sprite mapping', () => {
  it('maps every sim topping id to a verified atlas frame and one-word label', () => {
    for (const id of ['chashu', 'egg', 'nori', 'scallion', 'menma', 'corn'] as const) {
      expect(TOPPING_ART[id]?.label).toMatch(/^[A-Z][a-z]+$/);
      expect(TOPPING_ART[id]?.frame).toContain('/');
    }
    expect(TOPPING_ART.menma?.frame).toBe('topping/naruto');
    expect(TOPPING_ART.corn?.frame).toBe('ingredient/broth');
  });

  it('uses recipe bowls only, with a shoyu fallback', () => {
    for (const id of ['empty', 'shoyu', 'miso', 'tonkotsu', 'spicy']) {
      expect(bowlFrame(id)).toBe(`food/bowl_${id}`);
    }
    expect(bowlFrame('unknown')).toBe('food/bowl_shoyu');
  });

  it('derives footer copy from the required count and orientation', () => {
    expect(hintCopy(false, 2)).toContain('1-2 toppings');
    expect(hintCopy(true, 4)).toContain('1-4 toppings');
    expect(hintCopy(true, 3)).toContain('Tap pot');
    expect(hintCopy(true, 3)).toContain('Tap Serve');
    expect(hintCopy(false, 3)).not.toContain('Tap pot');
  });
});
