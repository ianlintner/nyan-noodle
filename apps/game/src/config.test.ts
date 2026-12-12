import { describe, expect, it } from 'vitest';
import { NATIVE_HEIGHT, NATIVE_WIDTH, computeIntegerZoom, computeViewportFit } from './config';

describe('computeIntegerZoom', () => {
  it('floors to an integer and never goes below 1', () => {
    expect(computeIntegerZoom(480, 270)).toBe(1);
    expect(computeIntegerZoom(100, 100)).toBe(1);
    expect(computeIntegerZoom(1920, 1080)).toBe(4);
    expect(computeIntegerZoom(1919, 1079)).toBe(3);
  });

  it('is limited by the tighter axis', () => {
    expect(computeIntegerZoom(4000, 600)).toBe(2);
  });
});

describe('viewport fitting', () => {
  it('uses the largest whole integer zoom and letterboxes the remainder', () => {
    const fit = computeViewportFit(1440, 810);
    expect(fit.zoom).toBe(3);
    expect(fit.integer).toBe(true);
    expect(fit.portrait).toBe(false);
    expect([fit.width, fit.height]).toEqual([NATIVE_WIDTH * 3, NATIVE_HEIGHT * 3]);
    expect([fit.left, fit.top]).toEqual([0, 0]);
  });

  it('keeps whole-pixel scaling when only one axis limits the fit', () => {
    const fit = computeViewportFit(1000, 600);
    expect(fit.zoom).toBe(2);
    expect([fit.left, fit.top]).toEqual([20, 30]);
  });

  it('falls back to an exact fractional scale on a narrow portrait phone', () => {
    const fit = computeViewportFit(390, 844);
    expect(fit.integer).toBe(false);
    expect(fit.portrait).toBe(true);
    expect(fit.zoom).toBeCloseTo(390 / NATIVE_WIDTH, 6);
    expect(fit.width).toBeCloseTo(390, 6);
    expect(fit.height).toBeCloseTo(219.375, 6);
    expect([fit.left, fit.top]).toEqual([0, 312]);
  });

  it('never produces a negative or oversized frame', () => {
    const sizes: [number, number][] = [
      [320, 480],
      [768, 1024],
      [1280, 720],
      [360, 640],
    ];
    for (const [w, h] of sizes) {
      const fit = computeViewportFit(w, h);
      expect(fit.width).toBeLessThanOrEqual(w + 0.001);
      expect(fit.height).toBeLessThanOrEqual(h + 0.001);
      expect(fit.left).toBeGreaterThanOrEqual(0);
      expect(fit.top).toBeGreaterThanOrEqual(0);
    }
  });

  describe('device pixel ratio', () => {
    it('uses whole device pixels per native pixel on a 3x landscape phone', () => {
      const fit = computeViewportFit(844, 390, 3);
      expect(fit.dpr).toBe(3);
      expect(fit.zoom).toBeCloseTo(4 / 3, 6);
      expect(fit.width).toBeCloseTo(640, 6);
      expect(fit.height).toBeCloseTo(360, 6);
      expect(fit.integer).toBe(true);
      expect((fit.width * fit.height) / (844 * 390)).toBeGreaterThanOrEqual(0.65);
    });

    it('uses a half-CSS-pixel step on a 2x portrait tablet', () => {
      const fit = computeViewportFit(820, 1180, 2);
      expect(fit.dpr).toBe(2);
      expect(fit.zoom).toBeCloseTo(1.5, 6);
      expect(fit.width).toBeCloseTo(720, 6);
      expect(fit.height).toBeCloseTo(405, 6);
      expect(fit.integer).toBe(true);
      expect((fit.width * fit.height) / (820 * 1180)).toBeGreaterThanOrEqual(0.28);
    });

    it('fits exactly at a 1.25 ratio without letterboxing', () => {
      const fit = computeViewportFit(1536, 864, 1.25);
      expect(fit.dpr).toBeCloseTo(1.25, 6);
      expect(fit.zoom).toBeCloseTo(3.2, 6);
      expect(fit.width).toBeCloseTo(1536, 6);
      expect(fit.height).toBeCloseTo(864, 6);
      expect(fit.left).toBeCloseTo(0, 6);
      expect(fit.top).toBeCloseTo(0, 6);
    });

    it('keeps the classic integer zoom at dpr 1', () => {
      const fit = computeViewportFit(1366, 768, 1);
      expect(fit.dpr).toBe(1);
      expect(fit.zoom).toBeCloseTo(2, 6);
      expect(fit.width).toBeCloseTo(960, 6);
      expect(fit.height).toBeCloseTo(540, 6);
      expect(fit.integer).toBe(true);
    });

    it('falls back to the exact fractional fit on a 3x portrait phone', () => {
      const fit = computeViewportFit(390, 844, 3);
      expect(fit.dpr).toBe(3);
      expect(fit.zoom).toBeCloseTo(0.8125, 6);
      expect(fit.width).toBeCloseTo(390, 6);
      expect(fit.height).toBeCloseTo(219.375, 6);
      expect(fit.integer).toBe(false);
      expect(fit.left).toBeCloseTo(0, 6);
      expect(fit.top).toBeCloseTo(312, 6);
    });

    it('treats zero and NaN ratios as 1', () => {
      for (const dpr of [0, Number.NaN]) {
        const fit = computeViewportFit(1440, 810, dpr);
        expect(fit.dpr).toBe(1);
        expect(fit.zoom).toBeCloseTo(3, 6);
        expect(fit.width).toBeCloseTo(1440, 6);
        expect(fit.height).toBeCloseTo(810, 6);
        expect(fit.integer).toBe(true);
        expect(fit.left).toBeCloseTo(0, 6);
        expect(fit.top).toBeCloseTo(0, 6);
      }
    });
  });
});
