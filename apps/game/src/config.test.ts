import { describe, expect, it } from 'vitest';
import {
  MAX_RENDER_SCALE,
  NATIVE_HEIGHT,
  NATIVE_WIDTH,
  computeIntegerZoom,
  computeViewportFit,
} from './config';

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
  it('draws one canvas pixel per device pixel when a whole zoom fits', () => {
    const fit = computeViewportFit(1440, 810);
    expect(fit.zoom).toBe(3);
    expect(fit.integer).toBe(true);
    expect(fit.portrait).toBe(false);
    expect([fit.width, fit.height]).toEqual([NATIVE_WIDTH * 3, NATIVE_HEIGHT * 3]);
    expect([fit.left, fit.top]).toEqual([0, 0]);
  });

  it('stays on whole pixels when that costs only a sliver of the width', () => {
    const fit = computeViewportFit(980, 600);
    expect(fit.zoom).toBe(2);
    expect(fit.renderScale).toBe(2);
    expect(fit.integer).toBe(true);
    expect([fit.left, fit.top]).toEqual([10, 30]);
  });

  it('fills the limiting side and draws at least as many pixels as the display has', () => {
    const screens: [number, number, number][] = [
      [1440, 790, 2],
      [1512, 982, 2],
      [1728, 1117, 2],
      [1366, 768, 1],
      [905, 509, 1],
      [1920, 970, 1],
      [2560, 1440, 1],
      [3440, 1440, 1],
      [390, 664, 3],
      [750, 342, 3],
    ];
    for (const [w, h, dpr] of screens) {
      const fit = computeViewportFit(w, h, dpr);
      expect(fit.width).toBeGreaterThanOrEqual(Math.min(w, (h * 16) / 9) * 0.96);
      expect(NATIVE_WIDTH * fit.renderScale).toBeGreaterThanOrEqual(fit.width * dpr - 1e-6);
      expect(Number.isInteger(fit.renderScale)).toBe(true);
    }
  });

  it('never draws more than a 4K canvas', () => {
    expect(NATIVE_WIDTH * MAX_RENDER_SCALE).toBe(3840);
    const fit = computeViewportFit(3840, 2160, 2);
    expect(fit.renderScale).toBe(MAX_RENDER_SCALE);
    expect(fit.width).toBe(3840);
    expect(fit.integer).toBe(false);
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
    it('fills the height of a 3x landscape phone', () => {
      const fit = computeViewportFit(844, 390, 3);
      expect(fit.dpr).toBe(3);
      expect(fit.height).toBeCloseTo(390, 6);
      expect(fit.renderScale).toBe(5);
      expect((fit.width * fit.height) / (844 * 390)).toBeGreaterThanOrEqual(0.8);
    });

    it('fills the width of a 2x portrait tablet', () => {
      const fit = computeViewportFit(820, 1180, 2);
      expect(fit.dpr).toBe(2);
      expect(fit.width).toBeCloseTo(820, 6);
      expect(fit.renderScale).toBe(4);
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

    it('fills a 1366x768 laptop instead of stopping at 2x', () => {
      const fit = computeViewportFit(1366, 768, 1);
      expect(fit.height).toBeCloseTo(768, 6);
      expect(fit.width).toBeCloseTo(1365.33, 1);
      expect(fit.renderScale).toBe(3);
      expect(fit.integer).toBe(false);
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
