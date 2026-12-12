import { describe, expect, it } from 'vitest';
import { PALETTE, contrastRatio } from './palette';
import { PALETTE_V2, TEXT_ON_CREAM } from './paletteV2';

describe('paletteV2', () => {
  const entries = Object.entries(PALETTE_V2);

  it('has 48 tokens', () => {
    expect(entries).toHaveLength(48);
  });

  it('has unique names and values', () => {
    expect(new Set(entries.map(([n]) => n)).size).toBe(48);
    expect(new Set(entries.map(([, v]) => v)).size).toBe(48);
  });

  it('uses lowercase #rrggbb and never pure black or white', () => {
    for (const [, hex] of entries) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(hex).not.toBe('#000000');
      expect(hex).not.toBe('#ffffff');
    }
  });

  it('keeps the classic 24 first, in name, value and order', () => {
    expect(entries.slice(0, 24)).toEqual(Object.entries(PALETTE));
  });

  it('TEXT_ON_CREAM tokens clear WCAG AA on cream', () => {
    for (const token of TEXT_ON_CREAM) {
      expect(contrastRatio(PALETTE_V2[token], PALETTE_V2.cream)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('chiliRed fails AA on cream, so it is banned for new text', () => {
    expect(contrastRatio(PALETTE_V2.chiliRed, PALETTE_V2.cream)).toBeLessThan(4.5);
  });

  it('charcoalFur stays distinguishable on catBlack', () => {
    expect(contrastRatio(PALETTE_V2.charcoalFur, PALETTE_V2.catBlack)).toBeGreaterThanOrEqual(1.4);
  });
});
