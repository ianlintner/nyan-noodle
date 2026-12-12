// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { quantize, snapLab, ciede2000 } from './quantize.mjs';
import { PALETTE_V2 } from './canvas.mjs';

function image(w, h, fill) {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set(fill(i % w, Math.floor(i / w)), i * 4);
  return { w, h, rgba };
}

const rgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

describe('quantize', () => {
  it('turns a 4x4 block of cream into one cream pixel', () => {
    const out = quantize(
      image(4, 4, () => [...rgb('#fef2d5'), 255]),
      4,
    );
    expect([out.w, out.h]).toEqual([1, 1]);
    expect(Array.from(out.rgba.slice(0, 3))).toEqual(rgb(PALETTE_V2.cream));
    expect(out.rgba[3]).toBe(255);
  });

  it('picks ink for a half-and-half block (ink has the lower 24-bit value)', () => {
    const out = quantize(
      image(4, 4, (x) => [...rgb(x < 2 ? '#fef2d5' : '#2a1c2d'), 255]),
      4,
    );
    expect(Array.from(out.rgba.slice(0, 3))).toEqual(rgb(PALETTE_V2.ink));
  });

  it('treats alpha 127 as transparent and alpha 128 as opaque', () => {
    const lo = quantize(
      image(4, 4, () => [...rgb('#fef2d5'), 127]),
      4,
    );
    expect(lo.rgba[3]).toBe(0);
    const hi = quantize(
      image(4, 4, () => [...rgb('#fef2d5'), 128]),
      4,
    );
    expect(hi.rgba[3]).toBe(255);
  });

  it('snaps exact palette colours to themselves', () => {
    for (const [token, hex] of Object.entries(PALETTE_V2)) expect(snapLab(...rgb(hex))).toBe(token);
  });

  it('matches the Sharma/Wu/Dalal CIEDE2000 reference pairs, including blue hues', () => {
    // Published reference data: Sharma, Wu & Dalal (2005), pairs 1-11 and 34.
    const pairs = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
      [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
      [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
      [[50, -1.1848, -84.8006], [50, 0, -82.7485], 1.0],
      [[50, -0.9009, -85.5211], [50, 0, -82.7485], 1.0],
      [[50, 0, 0], [50, -1, 2], 2.3669],
      [[50, -1, 2], [50, 0, 0], 2.3669],
      [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
      [[50, 2.49, -0.001], [50, -2.49, 0.001], 7.1792],
      [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
      [[50, 2.49, -0.001], [50, -2.49, 0.0012], 7.2195],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    ];
    for (const [a, b, expected] of pairs) {
      expect(ciede2000(a, b)).toBeCloseTo(expected, 3);
      expect(ciede2000(b, a)).toBeCloseTo(expected, 3);
    }
  });

  it('has a symmetric, zero-distance CIEDE2000 for identical colours', () => {
    expect(ciede2000([50, 20, -30], [50, 20, -30])).toBeCloseTo(0, 6);
    expect(ciede2000([50, -20, 30], [50, -20, 30])).toBeCloseTo(0, 6);
  });
});
