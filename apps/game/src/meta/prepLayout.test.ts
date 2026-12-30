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
      // Landscape's 270px-tall frame caps button heights at 30-34 native px;
      // portrait's 568px frame keeps every primary at 44 native px.
      expect(c.cssH, `${c.name} at ${w}x${h}`).toBeGreaterThanOrEqual(portrait ? 44 : 32);
    }
  });

  it.each(PHONES)('gives scale-2 labels at least 12 effective px at %sx%s', (w, h) => {
    const portrait = h > w;
    const layout: PrepLayout = portrait ? PREP_PORTRAIT : PREP_LANDSCAPE;
    const fit = computeViewportFit(w, h, 2, undefined, layout.width, layout.height);
    for (const c of prepEffectiveSizes(layout, fit.zoom).filter((x) => x.textScale === 2)) {
      expect(c.cssText, `${c.name} label at ${w}x${h}`).toBeGreaterThanOrEqual(12);
    }
  });

  it('draws every primary label at scale 2 with ink inside its face', () => {
    // Longest label actually drawn for each control (Courier: 4.8px/char at
    // scale 1, 9.6px/char at scale 2). Catches the landscape overflow where a
    // 2x "Buy 10"/"Open the shop!" outgrew a 46/136px face.
    const LABELS: Record<string, string> = {
      'price -': '-',
      'price +': '+',
      'buy stock': 'Buy 10',
      fill: 'Fill',
      pantry: 'Take 5 free bowls',
      upgrades: 'Upgrades',
      title: 'Title',
      'open shop': 'Open the shop!',
    };
    for (const layout of [PREP_LANDSCAPE, PREP_PORTRAIT]) {
      for (const c of layout.controls.filter((x) => x.primary)) {
        expect(c.textScale, c.name).toBe(2);
        const label =
          c.name === 'pantry' && layout === PREP_LANDSCAPE ? '5 free' : (LABELS[c.name] ?? c.name);
        expect(label.length * 9.6 + 8, `${c.name} ink in ${c.w}px face`).toBeLessThanOrEqual(c.w);
      }
    }
  });
});
