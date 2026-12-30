import { describe, expect, it } from 'vitest';
import { computeViewportFit } from '../config';
import { PREP_LANDSCAPE, PREP_PORTRAIT, prepEffectiveSizes, type PrepLayout } from './prepLayout';

const PHONES: [number, number][] = [
  [320, 568],
  [360, 640],
  [390, 844],
  [568, 320],
  [844, 390],
];

describe('classic Prep phone geometry', () => {
  it('uses a portrait native frame in portrait and landscape frame otherwise', () => {
    expect(PREP_PORTRAIT.width).toBeLessThan(PREP_PORTRAIT.height);
    expect(PREP_LANDSCAPE.width).toBeGreaterThan(PREP_LANDSCAPE.height);
  });

  it.each(PHONES)('keeps every Prep action >=24 CSS px at %sx%s', (w, h) => {
    const portrait = h > w;
    const layout: PrepLayout = portrait ? PREP_PORTRAIT : PREP_LANDSCAPE;
    const fit = computeViewportFit(w, h, 2, undefined, layout.width, layout.height);
    for (const c of prepEffectiveSizes(layout, fit.zoom)) {
      expect(c.cssW, `${c.name} width at ${w}x${h}`).toBeGreaterThanOrEqual(24);
      expect(c.cssH, `${c.name} height at ${w}x${h}`).toBeGreaterThanOrEqual(24);
    }
  });

  it.each(PHONES)('keeps primary actions >=44 CSS px where the frame allows at %sx%s', (w, h) => {
    const portrait = h > w;
    const layout: PrepLayout = portrait ? PREP_PORTRAIT : PREP_LANDSCAPE;
    const fit = computeViewportFit(w, h, 2, undefined, layout.width, layout.height);
    for (const c of prepEffectiveSizes(layout, fit.zoom).filter((x) => x.primary)) {
      // 568x320 is the only frame too short for 44px native buttons without
      // dropping below 24px elsewhere; it must still clear 32px.
      expect(c.cssH, `${c.name} at ${w}x${h}`).toBeGreaterThanOrEqual(w === 568 ? 32 : 44);
    }
  });

  it('gives primary labels at least 12 effective px in portrait', () => {
    const fit = computeViewportFit(
      320,
      568,
      2,
      undefined,
      PREP_PORTRAIT.width,
      PREP_PORTRAIT.height,
    );
    expect(PREP_PORTRAIT.primaryTextScale * 8 * fit.zoom).toBeGreaterThanOrEqual(12);
  });
});
