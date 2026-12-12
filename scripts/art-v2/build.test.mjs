// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { buildAtlases, buildPages } from './build.mjs';
import { FRAMES, CATEGORIES, ANIMATIONS } from './manifest.mjs';
import { packPage } from './pack-atlas.mjs';
import { checkProvenance } from './provenance.mjs';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const pages = buildPages();
const atlases = buildAtlases();

function frameAt(page, key) {
  const f = page.json.frames[key];
  const rgba = page.image.rgba;
  const rows = [];
  for (let y = f.frame.y; y < f.frame.y + f.frame.h; y++) {
    const row = [];
    for (let x = f.frame.x; x < f.frame.x + f.frame.w; x++)
      row.push(rgba[(y * page.image.w + x) * 4 + 3]);
    rows.push(row);
  }
  return rows;
}

describe('v2 atlas manifest', () => {
  it('lists exactly the shared table with animation counts', () => {
    expect(ANIMATIONS).toEqual({ idle: 4, walk: 6, slurp: 6 });
    expect(FRAMES).toHaveLength(26);
    expect(Object.keys(CATEGORIES)).toEqual([
      'cat',
      'tile',
      'prop',
      'fx',
      'backdrop',
      'food',
      'icon',
    ]);
    expect(CATEGORIES.cat.trimmed).toBe(true);
    for (const [key, c] of Object.entries(CATEGORIES))
      if (key !== 'cat') expect(c.trimmed).toBe(false);
  });
});

describe('v2 atlas build', () => {
  it('is deterministic', () => {
    expect([...buildAtlases().keys()]).toEqual([...atlases.keys()]);
    for (const [path, buf] of atlases) expect(sha(buildAtlases().get(path))).toBe(sha(buf));
  });

  it('matches the committed files exactly', () => {
    for (const [path, buf] of atlases) {
      expect(existsSync(path), path).toBe(true);
      expect(sha(readFileSync(path)), path).toBe(sha(buf));
    }
  });

  it('packs three pages no larger than 1024x1024', () => {
    expect(pages.map((p) => p.name)).toEqual(['cats-0', 'world-0', 'ui-food-0']);
    for (const page of pages) {
      expect(page.image.w).toBeLessThanOrEqual(1024);
      expect(page.image.h).toBeLessThanOrEqual(1024);
      expect(page.json.meta.size).toEqual({ w: page.image.w, h: page.image.h });
    }
  });

  it('extrudes a synthetic tile by 2 px on every edge', () => {
    const w = 32;
    const h = 32;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set([240, 120, 60, 255], i * 4);
    const page = packPage('world-0', [{ key: 'tile/cart_floor_0', image: { w, h, rgba } }], {
      FRAMES,
      CATEGORIES,
      ANIMATIONS,
    });
    const f = page.json.frames['tile/cart_floor_0'].frame;
    expect([f.w, f.h]).toEqual([36, 36]);
    const rows = frameAt(page, 'tile/cart_floor_0');
    for (const x of [0, 1, 34, 35]) expect(rows[0][x], `top ${x}`).toBe(255);
    for (const x of [0, 1, 34, 35]) expect(rows[35][x], `bottom ${x}`).toBe(255);
    for (const y of [0, 1, 34, 35]) expect(rows[y][0], `left ${y}`).toBe(255);
    for (const y of [0, 1, 34, 35]) expect(rows[y][35], `right ${y}`).toBe(255);
    for (let y = 2; y < 34; y++) for (let x = 2; x < 34; x++) expect(rows[y][x]).toBe(255);
  });

  it('trims every cat frame and records a fractional pivot', () => {
    const cats = pages.find((p) => p.name === 'cats-0');
    for (const def of FRAMES.filter((f) => f.category === 'cat')) {
      const entry = cats.json.frames[def.key];
      expect(entry.trimmed, def.key).toBe(true);
      expect(entry.sourceSize, def.key).toEqual({ w: 32, h: 48 });
      expect(entry.pivot, def.key).toEqual({ x: 0.5, y: 0.916667 });
    }
  });

  it('records the lantern bracket pivot', () => {
    const world = pages.find((p) => p.name === 'world-0');
    expect(world.json.frames['prop/lantern_bracket'].pivot).toEqual({ x: 0.5, y: 1 });
  });
});

describe('v2 provenance', () => {
  it('has no errors for the empty code-drawn source set', () => {
    expect(checkProvenance()).toEqual([]);
  });
});
