// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CanvasV2, tokenColor } from '../canvas.mjs';
import { __testShapes, alleyBackdropFrames } from './alleyBackdrop.mjs';

const { wrapDX, wrapEllipse, wrapRect } = __testShapes;
const isToken = (image, x, y, token) => {
  const [r, g, b] = tokenColor(token);
  const i = (y * image.w + x) * 4;
  return image.rgba[i] === r && image.rgba[i + 1] === g && image.rgba[i + 2] === b;
};

describe('periodic alley shapes', () => {
  it('keeps signed horizontal distances on the near side of the wrap', () => {
    expect(wrapDX(0, 198)).toBe(-198 + 256);
    expect(wrapDX(198, 198)).toBe(0);
    expect(wrapDX(200, 198)).toBe(2);
    expect(wrapDX(255, 0)).toBe(-1);
  });

  it('draws both halves of a non-wrapping ellipse', () => {
    const c = new CanvasV2(256, 128);
    wrapEllipse(c, 198, 28, 7, 7, 'glowPale');
    const im = c.toImage();
    for (const x of [192, 193, 194, 195, 196, 197, 198, 199, 200, 201, 202, 203, 204])
      expect(isToken(im, x, 28, 'glowPale'), `x=${x}`).toBe(true);
  });

  it('wraps an ellipse across the horizontal seam to both sides', () => {
    const c = new CanvasV2(256, 128);
    wrapEllipse(c, 0, 20, 6, 4, 'glowPale');
    const im = c.toImage();
    for (const x of [0, 1, 2, 3, 4, 5, 6, 250, 251, 252, 253, 254, 255])
      expect(isToken(im, x, 20, 'glowPale'), `x=${x}`).toBe(true);
  });

  it('wraps rectangles by reducing the destination x modulo 256', () => {
    const c = new CanvasV2(256, 128);
    wrapRect(c, 252, 10, 8, 2, 'glowPale');
    const im = c.toImage();
    for (const x of [252, 253, 254, 255, 0, 1, 2, 3])
      expect(isToken(im, x, 10, 'glowPale'), `x=${x}`).toBe(true);
  });
});

describe('alley backdrop artwork', () => {
  it('shows a crescent moon with its lit left side and a dark bite', () => {
    const sky = alleyBackdropFrames()[0].image;
    // The lit disc is centred on x=198; the nightDeep bite is centred on x=201.
    for (const x of [192, 194]) expect(isToken(sky, x, 28, 'glowPale'), `moon x=${x}`).toBe(true);
    for (const x of [199, 201, 204])
      expect(isToken(sky, x, 26, 'nightDeep'), `bite x=${x}`).toBe(true);
  });

  it('renders both sides of the pine canopies, stall lanterns and puddles', () => {
    const [sky, roofs, stalls, street] = alleyBackdropFrames().map((f) => f.image);
    for (const x of [60, 65, 70, 75, 80])
      expect(isToken(roofs, x, 34, 'mossDeep'), `pine ${x}`).toBe(true);
    for (const x of [6, 7, 13, 14])
      expect(isToken(stalls, x, 27, 'crimsonDeep'), `lantern ${x}`).toBe(true);
    for (const x of [15, 20, 24, 28, 33])
      expect(isToken(street, x, 44, 'lavenderSleep'), `puddle ${x}`).toBe(true);
    // Pine at cx=224 also draws its right half, which used to be the only side.
    expect(isToken(roofs, 230, 30, 'mossDeep')).toBe(true);
    expect(sky.w).toBe(256);
  });
});
