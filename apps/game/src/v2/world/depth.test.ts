import { describe, expect, it } from 'vitest';
import { DEPTH, yDepth } from './depth';

describe('DEPTH', () => {
  it('orders the static bands monotonically', () => {
    expect(DEPTH.SKY).toBeLessThan(DEPTH.ALLEY_FAR);
    expect(DEPTH.ALLEY_FAR).toBeLessThan(DEPTH.ALLEY_MID);
    expect(DEPTH.ALLEY_MID).toBeLessThan(DEPTH.ALLEY_NEAR);
    expect(DEPTH.ALLEY_NEAR).toBeLessThan(DEPTH.FLOOR);
    expect(DEPTH.FLOOR).toBeLessThan(DEPTH.WALL);
    expect(DEPTH.WALL).toBeLessThan(DEPTH.WORLD_MAX);
    expect(DEPTH.WORLD_MAX).toBeLessThan(DEPTH.BUBBLE);
  });
});

describe('yDepth', () => {
  it('is monotonic across texel rows', () => {
    let previous = -Infinity;
    for (let y = 0; y <= 256; y++) {
      const depth = yDepth(y);
      expect(depth).toBeGreaterThanOrEqual(previous);
      previous = depth;
    }
    expect(yDepth(0)).toBe(0);
    expect(yDepth(128)).toBe(128);
  });

  it('rounds and applies a bias', () => {
    expect(yDepth(10.4)).toBe(10);
    expect(yDepth(10.6)).toBe(11);
    expect(yDepth(10, -2)).toBe(8);
  });

  it('clamps to the world band', () => {
    expect(yDepth(-9999)).toBe(0);
    expect(yDepth(99999)).toBe(DEPTH.WORLD_MAX);
  });
});
