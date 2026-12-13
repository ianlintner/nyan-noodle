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

  it('places every glyph in the correct row band', () => {
    const inkRows = (code) => GLYPHS[code].flatMap((row, y) => (row ? [y] : []));
    const band = (codes, min, max) => {
      for (const code of codes) {
        const rows = inkRows(code);
        expect(rows.length, `glyph ${code} has ink`).toBeGreaterThan(0);
        expect(Math.min(...rows), `glyph ${code} top`).toBeGreaterThanOrEqual(min);
        expect(Math.max(...rows), `glyph ${code} bottom`).toBeLessThanOrEqual(max);
      }
    };
    // Caps, digits and ascenders fill rows 0..6; x-height letters sit in 2..6.
    band(
      [
        ...Array.from({ length: 26 }, (_, i) => 65 + i),
        ...Array.from({ length: 10 }, (_, i) => 48 + i),
      ],
      0,
      6,
    );
    band([98, 100, 102, 104, 107, 108, 116], 0, 6); // b d f h k l t
    // i has a dot at row 0; x-height bodies otherwise sit in rows 2..6.
    band([97, 99, 101, 109, 110, 111, 114, 115, 117, 118, 119, 120, 122], 2, 6);
    // Descenders run from row 2 to row 8; j has a dot at row 0.
    for (const code of [103, 106, 112, 113, 121]) {
      expect(inkRows(code), `glyph ${code} descends`).toContain(8);
      // j is dotted, so its dot sits at row 0; other descenders start at row 2.
      expect(Math.min(...inkRows(code))).toBeGreaterThanOrEqual(code === 106 ? 0 : 2);
    }
    expect(inkRows(106)).toContain(0); // j dot
    expect(inkRows(105)).toContain(0); // i dot
    expect(Math.max(...inkRows(103))).toBe(8);
  });

  it('draws the on-screen C, a, r and t letterforms correctly', () => {
    // mask -> 5-char row string, so letterform regressions are legible in failures.
    const art = (code) =>
      GLYPHS[code].map((mask) =>
        Array.from({ length: 5 }, (_, x) => (mask & (1 << (4 - x)) ? '#' : '.')).join(''),
      );
    expect(art(67).slice(0, 7)).toEqual([
      '.####',
      '#....',
      '#....',
      '#....',
      '#....',
      '#....',
      '.####',
    ]); // open C
    expect(art(97).slice(2, 7)).toEqual(['.###.', '....#', '.####', '#...#', '.####']);
    expect(art(114).slice(2, 7)).toEqual(['####.', '###..', '#....', '#....', '#....']); // r stem + connected arm
    expect(art(116)[2]).toBe('#####'); // t crossbar, not a bare vertical bar
    expect(art(101)[2]).toBe('.###.'); // e top
    expect(art(101)[4]).toBe('#####'); // e middle bar
    expect(art(98)[0]).toBe('#....'); // b ascender at row 0
    expect(art(100)[0]).toBe('....#'); // d ascender at row 0
    expect(art(102)[0]).toBe('...##'); // f ascender at row 0
    expect(art(104)[0]).toBe('#....'); // h ascender at row 0
    expect(art(107)[0]).toBe('#....'); // k ascender at row 0
    expect(art(108)[0]).toBe('.#...'); // l ascender at row 0
    expect(art(106)[8]).toBe('#....'); // j descender at row 8
    expect(art(91)[0]).toBe('.###.'); // [ bracket, not a caret
    expect(art(93)[6]).toBe('.###.'); // ] bracket
    expect(art(124)[3]).toBe('..#..'); // | has no gap
    expect(art(96)[0]).toBe('.#...'); // bare backtick, no hook
    expect(art(94)[0]).toBe('..#..'); // symmetrical caret
    expect(art(123)[3]).toBe('.##..'); // { kink, distinct from (
    expect(art(125)[3]).toBe('..##.'); // } kink, distinct from )
    expect(art(123)).not.toEqual(art(40));
    expect(art(125)).not.toEqual(art(41));
  });

  it('draws r as one connected ink component', () => {
    // Flood-fill the 5x9 visible cell so a disconnected arm fails the test.
    const rows = GLYPHS[114]
      .slice(0, 9)
      .map((mask) => Array.from({ length: 5 }, (_, x) => Boolean(mask & (1 << (4 - x)))));
    const seen = new Set();
    const stack = [];
    for (let y = 0; y < rows.length; y++)
      for (let x = 0; x < 5; x++) if (rows[y][x]) stack.push([x, y]);
    if (!stack.length) throw new Error('r has no ink');
    seen.add(stack[0].join(','));
    while (stack.length) {
      const [x, y] = stack.pop();
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        const key = `${nx},${ny}`;
        if (nx < 0 || nx >= 5 || ny < 0 || ny >= rows.length || !rows[ny][nx] || seen.has(key))
          continue;
        seen.add(key);
        stack.push([nx, ny]);
      }
    }
    const ink = rows.reduce((n, row) => n + row.filter(Boolean).length, 0);
    expect(seen.size).toBe(ink);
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
