// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { decodePng } from '../art/core.mjs';
// prettier-ignore
import { existsSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildAtlases, buildPages, buildFrames, OUT_DIR } from './build.mjs';
import { FRAMES, CATEGORIES, ANIMATIONS } from './manifest.mjs';
import { A2_WEATHER_SPECS } from './manifestA2.mjs';
import { WEATHER_A2_SPECS, weatherFrames } from './pieces/weather.mjs';
import { packPage } from './pack-atlas.mjs';
import { buildAllManifestFrames } from './frames.mjs';
import { checkProvenance } from './provenance.mjs';
import { expectPngEqual } from './png-equality.mjs';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const pages = buildPages();
const atlases = buildAtlases();

describe('v2 atlas manifest', () => {
  it('lists exactly the shared table with animation counts', () => {
    expect(ANIMATIONS).toEqual({
      idle: 4,
      walk: 6,
      sit: 3,
      slurp: 6,
      happy: 4,
      sleepy: 4,
      wave: 4,
      cook: 4,
      carry: 4,
      pet: 3,
      nap: 3,
    });
    // NN-A2.3 adds 432 cats + 2 expressions + 11 accessories (445) to the
    // merged base of 308 (which is 307 in the card + NN-FIX's extra icon).
    // The card's literal 752 is therefore 753 on this base; merged wins.
    expect(FRAMES).toHaveLength(308 + 445 + 90 + 12);
    expect(FRAMES).toHaveLength(855);
    // The manifest and the pixel builders must always agree on the A2.5 table.
    expect(WEATHER_A2_SPECS).toEqual(A2_WEATHER_SPECS);
    // prettier-ignore
    for (const [id, w, h] of A2_WEATHER_SPECS) { expect(FRAMES.find((f) => f.key === `fx/${id}`)).toMatchObject({ category: 'fx', w, h, pivot: null }); expect(weatherFrames().find((f) => f.key === `fx/${id}`)?.image).toBeDefined(); }
    expect(new Set(FRAMES.map((f) => f.key)).size).toBe(FRAMES.length);
    // Frozen NN-A0/NN-A1 prefix: exact metadata and restored source pixels
    // recorded from the merged 5e32622 baseline before A2 frames were added.
    const meta = FRAMES.slice(0, 224).map((f) => [f.key, f.category, f.w, f.h, f.pivot]);
    expect(sha(JSON.stringify(meta))).toBe(
      '25a4dadecaa106c298777699c11015f08305594ae043a4e647dac04314ec25b5',
    );
    const sources = new Map(buildFrames().map((f) => [f.key, f.image]));
    const pixelSha = (a, b) =>
      sha(
        Buffer.concat(
          FRAMES.slice(a, b).map((def) =>
            Buffer.from(sources.get(def.key).image ?? sources.get(def.key).rgba),
          ),
        ),
      );
    expect(pixelSha(0, 26)).toBe(
      'ed983e5b89536b1fcb1efb921df6c6770d05652e13056744dbcb6b6f1e77a0c1',
    );
    expect(pixelSha(26, 224)).toBe(
      '8e3ba80bc952c053cc1dd29e7106adfa1190316b0e8cbe7912f3635143bf3058',
    );
    expect(FRAMES.slice(0, 26).map((f) => f.key)).toEqual([
      ...[
        'cat/tabby/idle_0',
        'cat/tabby/idle_1',
        'cat/tabby/idle_2',
        'cat/tabby/idle_3',
        'cat/tabby/walk_0',
        'cat/tabby/walk_1',
        'cat/tabby/walk_2',
        'cat/tabby/walk_3',
        'cat/tabby/walk_4',
        'cat/tabby/walk_5',
        'cat/tabby/slurp_0',
        'cat/tabby/slurp_1',
        'cat/tabby/slurp_2',
        'cat/tabby/slurp_3',
        'cat/tabby/slurp_4',
        'cat/tabby/slurp_5',
      ],
      'tile/cart_floor_0',
      'tile/cart_floor_1',
      'tile/cart_floor_2',
      'tile/cart_floor_3',
      'tile/cart_wall_0',
      'tile/cart_wall_1',
      'prop/lantern_bracket',
      'fx/shadow_small',
      'food/bowl_tonkotsu_counter',
      'food/bowl_tonkotsu_table',
    ]);
    expect(Object.keys(CATEGORIES)).toEqual([
      'cat',
      'catOverlay',
      'catAccessory',
      'portrait',
      'tile',
      'prop',
      'fx',
      'backdrop',
      'food',
      'icon',
      'ui',
    ]);
    expect(CATEGORIES.cat.trimmed).toBe(true);
    expect(CATEGORIES.catAccessory.trimmed).toBe(true);
    for (const [key, c] of Object.entries(CATEGORIES))
      if (key !== 'cat' && key !== 'catAccessory') expect(c.trimmed).toBe(false);
  });
});

describe('v2 atlas build', () => {
  it('hands every caller independent frame buffers', () => {
    const first = buildFrames()[0];
    const before = Buffer.from(first.image.rgba);
    first.image.rgba[0] ^= 0xff; // a caller may mutate what it receives
    const next = buildFrames()[0];
    expect(next.key).toBe(first.key);
    expect(Buffer.from(next.image.rgba).equals(before)).toBe(true);
    const custom = buildAllManifestFrames([FRAMES[0], FRAMES[26]]);
    expect(custom.map((f) => f.key)).toEqual([FRAMES[0].key, FRAMES[26].key]);
    expect(custom.every((f) => f.image.rgba.length > 0)).toBe(true);
    expect(globalThis[Symbol.for('nyan.v2.frames.cache')]).toBeUndefined();
  });

  it('declares all nine topping overlays without importing sim TypeScript types', () => {
    // prettier-ignore
    const toppings = ['chashu', 'egg', 'nori', 'scallion', 'menma', 'corn', 'chili', 'yuzu', 'naruto'];
    for (const id of toppings)
      expect(
        FRAMES.some((f) => f.key === `food/top_${id}` && f.w === 48 && f.h === 48),
        `food/top_${id}`,
      ).toBe(true);
    for (const f of FRAMES.filter((d) => d.key.startsWith('food/top_'))) {
      expect(toppings, f.key).toContain(f.key.slice('food/top_'.length));
      expect(f.pivot, f.key).toBeNull();
    }
  });

  // Rebuilds every atlas twice; on a loaded CI worker it can exceed 5s.
  it('is deterministic', () => {
    expect([...buildAtlases().keys()]).toEqual([...atlases.keys()]);
    for (const [path, buf] of atlases) expect(sha(buildAtlases().get(path))).toBe(sha(buf));
  }, 20_000);

  // PNG IDAT compression is zlib-version dependent, so compare the decoded
  // pixels and the PNG header; the JSON side is still compared byte-for-byte.
  it('matches the committed files exactly', () => {
    for (const [path, buf] of atlases) {
      expect(existsSync(path), path).toBe(true);
      const committed = readFileSync(path);
      if (path.endsWith('.png')) expectPngEqual(buf, committed, expect, path);
      else expect(committed, path).toEqual(buf);
    }
  }, 60_000);

  it('packs three pages no larger than 1024x1024', () => {
    expect(pages.map((p) => p.name)).toEqual(['cats-0', 'world-0', 'ui-food-0']);
    const world = pages.find((p) => p.name === 'world-0');
    expect(Object.keys(world.json.frames)).toHaveLength(138); // NN-A2.5 contract
    const cats = pages.find((p) => p.name === 'cats-0');
    expect(Object.keys(cats.json.frames)).toHaveLength(561); // NN-A2.3 contract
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
    expect([f.w, f.h]).toEqual([32, 32]);
    expect(page.json.frames['tile/cart_floor_0'].sourceSize).toEqual({ w: 32, h: 32 });
    // The 2px bleed sits outside the JSON frame rect, on every edge.
    const alpha = (x, y) => page.image.rgba[(y * page.image.w + x) * 4 + 3];
    for (const x of [f.x - 2, f.x - 1, f.x, f.x + 31, f.x + 32, f.x + 33])
      expect(alpha(x, f.y - 2), `top ${x}`).toBe(255);
    for (const x of [f.x - 2, f.x - 1, f.x, f.x + 31, f.x + 32, f.x + 33])
      expect(alpha(x, f.y + 33), `bottom ${x}`).toBe(255);
    for (const y of [f.y - 2, f.y - 1, f.y, f.y + 31, f.y + 32, f.y + 33])
      expect(alpha(f.x - 2, y), `left ${y}`).toBe(255);
    for (const y of [f.y - 2, f.y - 1, f.y, f.y + 31, f.y + 32, f.y + 33])
      expect(alpha(f.x + 33, y), `right ${y}`).toBe(255);
  });

  it('extrudes every tile and backdrop frame by 2 px on every edge', () => {
    const world = pages.find((p) => p.name === 'world-0');
    const sources = new Map(buildFrames().map((f) => [f.key, f.image]));
    const defs = FRAMES.filter((d) => d.category === 'tile' || d.category === 'backdrop');
    expect(defs.length).toBeGreaterThan(10);
    for (const def of defs) {
      const { x, y, w, h } = world.json.frames[def.key].frame;
      const image = sources.get(def.key);
      const pixel = (px, py) => [
        ...world.image.rgba.slice((py * world.image.w + px) * 4, (py * world.image.w + px) * 4 + 4),
      ];
      const at = (sx, sy) => {
        const i =
          (Math.max(0, Math.min(image.h - 1, sy)) * image.w +
            Math.max(0, Math.min(image.w - 1, sx))) *
          4;
        return [...image.rgba.slice(i, i + 4)];
      };
      for (let dx = 0; dx < w; dx++) {
        expect(pixel(x + dx, y - 2), `${def.key}: top ${dx}`).toEqual(at(dx, 0));
        expect(pixel(x + dx, y - 1), `${def.key}: top ${dx}`).toEqual(at(dx, 0));
        expect(pixel(x + dx, y + h), `${def.key}: bottom ${dx}`).toEqual(at(dx, image.h - 1));
        expect(pixel(x + dx, y + h + 1), `${def.key}: bottom ${dx}`).toEqual(at(dx, image.h - 1));
      }
      for (let dy = 0; dy < h; dy++) {
        expect(pixel(x - 2, y + dy), `${def.key}: left ${dy}`).toEqual(at(0, dy));
        expect(pixel(x - 1, y + dy), `${def.key}: left ${dy}`).toEqual(at(0, dy));
        expect(pixel(x + w, y + dy), `${def.key}: right ${dy}`).toEqual(at(image.w - 1, dy));
        expect(pixel(x + w + 1, y + dy), `${def.key}: right ${dy}`).toEqual(at(image.w - 1, dy));
      }
    }
  });

  it('repeats every alley backdrop seamlessly across the horizontal seam', () => {
    const sources = new Map(buildFrames().map((f) => [f.key, f.image]));
    for (const def of FRAMES.filter((d) => d.category === 'backdrop')) {
      const { w, h, rgba } = sources.get(def.key);
      for (let y = 0; y < h; y++) {
        const left = [...rgba.slice(y * w * 4, y * w * 4 + 4)];
        const right = [...rgba.slice((y * w + w - 1) * 4, (y * w + w - 1) * 4 + 4)];
        expect(left, `${def.key}: row ${y}`).toEqual(right);
      }
    }
  });

  it('keeps untrimmed JSON frame rects at source size', () => {
    for (const page of pages)
      for (const def of FRAMES.filter((d) => CATEGORIES[d.category].page === page.name)) {
        const entry = page.json.frames[def.key];
        if (entry.trimmed) continue;
        expect([entry.frame.w, entry.frame.h], def.key).toEqual([def.w, def.h]);
        expect(entry.spriteSourceSize, def.key).toEqual({ x: 0, y: 0, w: def.w, h: def.h });
      }
  });

  it('trims every cat frame and records a fractional pivot', () => {
    const cats = pages.find((p) => p.name === 'cats-0');
    for (const def of FRAMES.filter((f) => f.category === 'cat')) {
      const entry = cats.json.frames[def.key];
      expect(entry.trimmed, def.key).toBe(true);
      expect(entry.sourceSize, def.key).toEqual({ w: 32, h: 48 });
      expect(entry.pivot, def.key).toEqual({ x: 0.5, y: 0.916667 });
      expect(entry.frame.w, def.key).toBe(entry.spriteSourceSize.w);
      expect(entry.frame.h, def.key).toBe(entry.spriteSourceSize.h);
      expect(entry.spriteSourceSize.w, def.key).toBeLessThan(def.w);
    }
  });

  it('records the lantern bracket pivot', () => {
    const world = pages.find((p) => p.name === 'world-0');
    expect(world.json.frames['prop/lantern_bracket'].pivot).toEqual({ x: 0.5, y: 1 });
  });

  it('round-trips every frame rect to the source pixels', () => {
    const sources = new Map(buildFrames().map((f) => [f.key, f.image]));
    for (const page of pages) {
      // Decode the built atlas so this covers the committed PNG bytes too.
      const img = decodePng(readFileSync(`${OUT_DIR}/${page.name}.png`));
      expect([img.w, img.h]).toEqual([page.image.w, page.image.h]);
      for (const [key, entry] of Object.entries(page.json.frames)) {
        const src = sources.get(key);
        const { x, y, w, h } = entry.frame;
        const sx = entry.trimmed ? entry.spriteSourceSize.x : 0;
        const sy = entry.trimmed ? entry.spriteSourceSize.y : 0;
        let mismatch = 0;
        for (let dy = 0; dy < h; dy++)
          for (let dx = 0; dx < w; dx++) {
            const ax = x + dx;
            const ay = y + dy;
            if (ax < 0 || ay < 0 || ax >= img.w || ay >= img.h) {
              mismatch++;
              continue;
            }
            for (let c = 0; c < 4; c++)
              if (
                img.rgba[(ay * img.w + ax) * 4 + c] !==
                src.rgba[((sy + dy) * src.w + sx + dx) * 4 + c]
              ) {
                mismatch++;
                break;
              }
          }
        expect(mismatch, `${key}: ${mismatch}/${w * h} pixels differ`).toBe(0);
      }
    }
  });

  it('rejects a frame wider than any candidate page', () => {
    const w = 1100;
    const rgba = new Uint8Array(w * 8 * 4).fill(255);
    expect(() =>
      packPage('cats-0', [{ key: 'cat/tabby/idle_0', image: { w, h: 8, rgba } }], {
        FRAMES,
        CATEGORIES,
        ANIMATIONS,
      }),
    ).toThrow(/does not fit/);
  });
});

describe('v2 provenance', () => {
  it('has no errors for the empty code-drawn source set', () => {
    expect(checkProvenance()).toEqual([]);
  });

  it('reports invalid rows, missing files, hash mismatches and unlisted stills', () => {
    const dir = mkdtempSync(join(tmpdir(), 'art2-prov-'));
    const prev = process.cwd();
    try {
      process.chdir(dir);
      mkdirSync('art-src/stills', { recursive: true });
      writeFileSync('art-src/stills/a.png', 'a');
      writeFileSync('art-src/stills/b.png', 'b');
      writeFileSync('art-src/stills/c.png', 'c');
      mkdirSync('art-src/dir');
      const row = (file, sha256) =>
        JSON.stringify({
          file,
          method: 'hand',
          model: '',
          seed: null,
          prompt_sha256: null,
          est_cost_usd: 0,
          sha256,
          approved: true,
        });
      writeFileSync(
        'art-src/provenance.jsonl',
        [
          'null',
          row('art-src/stills/a.png', 'a'.repeat(64)),
          row('art-src/stills/b.png', sha('b')),
          row('art-src/stills/missing.png', '0'.repeat(64)),
          row('../outside.png', '0'.repeat(64)),
          row('art-src/dir', '0'.repeat(64)),
        ].join('\n') + '\n',
      );
      const errors = checkProvenance();
      expect(errors.some((e) => e.includes('row is not a JSON object'))).toBe(true);
      expect(errors.some((e) => e.includes('sha256 does not match'))).toBe(true);
      expect(errors.some((e) => e.includes('file is missing'))).toBe(true);
      expect(errors.some((e) => e.includes('outside art-src'))).toBe(true);
      expect(errors.some((e) => e.includes('expected exactly one provenance row'))).toBe(true);
    } finally {
      process.chdir(prev);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects a provenance row whose symlink escapes art-src', () => {
    const dir = mkdtempSync(join(tmpdir(), 'art2-prov-link-'));
    const prev = process.cwd();
    try {
      process.chdir(dir);
      mkdirSync('art-src/stills', { recursive: true });
      writeFileSync('outside.png', 'x');
      symlinkSync('../../outside.png', 'art-src/stills/link.png');
      writeFileSync(
        'art-src/provenance.jsonl',
        JSON.stringify({
          file: 'art-src/stills/link.png',
          method: 'hand',
          model: '',
          seed: null,
          prompt_sha256: null,
          est_cost_usd: 0,
          sha256: sha('x'),
          approved: true,
        }) + '\n',
      );
      const errors = checkProvenance();
      expect(errors.some((e) => e.includes('outside art-src'))).toBe(true);
    } finally {
      process.chdir(prev);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
