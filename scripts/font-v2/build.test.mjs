// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodePng } from '../art/core.mjs';
import { buildFontAssets } from './build.mjs';
import { BASELINE, CAP_HEIGHT, CELL_H, CELL_W, GLYPHS, LINE_HEIGHT, X_ADVANCE } from './glyphs.mjs';

const PNG_URL = new URL('../../apps/game/src/v2/assets/fonts/nyan-pixel.png', import.meta.url);
const XML_URL = new URL('../../apps/game/src/v2/assets/fonts/nyan-pixel.xml', import.meta.url);

describe('v2 pixel font builder', () => {
  it('has deterministic, structurally valid glyphs for ASCII 32..126', () => {
    expect(Object.keys(GLYPHS)).toHaveLength(95);
    expect([CELL_W, CELL_H, CAP_HEIGHT, LINE_HEIGHT, BASELINE, X_ADVANCE]).toEqual([
      6, 11, 7, 11, 7, 6,
    ]);
    for (let code = 32; code <= 126; code++) {
      const glyph = GLYPHS[code];
      expect(glyph, `glyph ${code}`).toHaveLength(11);
      for (const row of glyph) expect(row).toBeGreaterThanOrEqual(0);
      for (const row of glyph) expect(row).toBeLessThanOrEqual(0x1f);
    }
    // Cap forms start at row 0; x-height bodies start at row 2.
    expect(GLYPHS[65][0]).toBeGreaterThan(0); // A
    expect(GLYPHS[97][0]).toBe(0); // a
    expect(GLYPHS[97][2]).toBeGreaterThan(0);
    expect(GLYPHS[103][8]).toBeGreaterThan(0); // g descender
    expect(GLYPHS[105][0]).toBeGreaterThan(0); // i dot
  });

  it('builds the same bytes every run', () => {
    const a = buildFontAssets();
    const b = buildFontAssets();
    expect(a.png.equals(b.png)).toBe(true);
    expect(a.xml).toBe(b.xml);
  });

  it('emits a 96x66 tint mask and 95 BMFont chars', () => {
    const { png, xml } = buildFontAssets();
    expect(decodePng(png).w).toBe(96);
    expect(decodePng(png).h).toBe(66);
    expect(xml).toContain('lineHeight="11" base="7" scaleW="96" scaleH="66"');
    expect(xml.match(/<char /g)).toHaveLength(95);
    for (let code = 32; code <= 126; code++) {
      expect(xml, `char ${code}`).toContain(`<char id="${code}"`);
    }
  });

  it('matches the committed assets', () => {
    const { png, xml } = buildFontAssets();
    const committedXml = readFileSync(XML_URL, 'utf8');
    expect(committedXml).toBe(xml);
    const committedPng = readFileSync(PNG_URL);
    // zlib streams can differ between Node versions; pixels are the contract.
    if (committedPng.equals(png)) return;
    expect(decodePng(committedPng).rgba).toEqual(decodePng(png).rgba);
  });
});
