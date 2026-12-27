// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildPages, buildFrames, MANIFEST } from './build.mjs';
import { FRAMES } from './manifest.mjs';
import { packPage } from './pack-atlas.mjs';
import { isOutlineColor, pixelHex } from './outline.mjs';
import { PALETTE_V2 } from './canvas.mjs';
import { validateAtlasV2, loadCommittedPages } from './validate.mjs';
import { buildSheets } from './contact-sheet.mjs';
import { readFileSync } from 'node:fs';

const clean = () => structuredClone(buildPages());
const pageWith = (pages, key) => pages.find((p) => p.json.frames[key]);
const rectOf = (pages, key) => pageWith(pages, key).json.frames[key].frame;
const rules = (errors, rule) => errors.filter((e) => e.includes(`: ${rule}:`));

describe('validateAtlasV2', () => {
  it('accepts the committed atlas pages', () => {
    const pages = loadCommittedPages();
    expect(pages.length).toBeGreaterThan(0);
    expect(validateAtlasV2(pages, MANIFEST)).toEqual([]);
  });

  it('reports an out-of-range animation frame index as frames', () => {
    const pages = clean();
    const key = 'cat/tabby/walk_99';
    const source = pageWith(pages, 'cat/tabby/walk_5').json.frames['cat/tabby/walk_5'];
    const page = pageWith(pages, 'cat/tabby/walk_5');
    page.json.frames[key] = structuredClone(source);
    const errors = rules(validateAtlasV2(pages, MANIFEST), 'frames');
    expect(errors).toContain(`${key}: frames: walk has 6 numbered frames; index is out of range`);
  });
  it('reports malformed metadata without throwing', () => {
    const pages = clean();
    const key = 'cat/tabby/idle_0';
    delete pageWith(pages, key).json.frames[key].sourceSize;
    expect(() => validateAtlasV2(pages, MANIFEST)).not.toThrow();
    expect(
      rules(validateAtlasV2(pages, MANIFEST), 'size').some((e) => e.startsWith(`${key}: size:`)),
    ).toBe(true);
  });

  it.each([
    [
      'negative sourceSize width',
      (entry) => {
        entry.sourceSize.w = -1;
      },
    ],
    [
      'trim rect outside sourceSize',
      (entry) => {
        entry.spriteSourceSize.x = entry.sourceSize.w + 1;
      },
    ],
    [
      'shrunken untrimmed frame',
      (entry) => {
        entry.frame.w = 1;
        entry.frame.h = 1;
        entry.spriteSourceSize.w = 1;
        entry.spriteSourceSize.h = 1;
      },
    ],
  ])('reports %s as size without throwing', (_label, breakEntry) => {
    const pages = clean();
    const key = 'tile/cart_floor_0';
    breakEntry(pageWith(pages, key).json.frames[key]);
    let errors;
    expect(() => {
      errors = validateAtlasV2(pages, MANIFEST);
    }).not.toThrow();
    expect(rules(errors, 'size').some((e) => e.startsWith(`${key}: size:`))).toBe(true);
  });

  it('reports one off-palette pixel as palette', () => {
    const pages = clean();
    const key = 'cat/tabby/idle_0';
    const r = rectOf(pages, key);
    const page = pageWith(pages, key);
    const i = ((r.y + 2) * page.image.w + r.x + 2) * 4;
    expect(PALETTE_V2.cream).not.toBe('#010203');
    page.image.rgba.set([1, 2, 3, 255], i);
    const errors = rules(validateAtlasV2(pages, MANIFEST), 'palette');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toMatch(new RegExp(`^${key.replaceAll('/', '\\/')}: palette:`));
  });

  it('reports a recoloured outline as outline', () => {
    const pages = clean();
    const key = 'cat/tabby/idle_0';
    const r = rectOf(pages, key);
    const page = pageWith(pages, key);
    const cream = PALETTE_V2.cream
      .slice(1)
      .match(/../g)
      .map((h) => parseInt(h, 16));
    let changed = 0;
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) {
        const i = (y * page.image.w + x) * 4;
        if (page.image.rgba[i + 3] === 255 && isOutlineColor(pixelHex(page.image.rgba, i))) {
          page.image.rgba.set([...cream, 255], i);
          changed++;
        }
      }
    expect(changed).toBeGreaterThan(0);
    const errors = rules(validateAtlasV2(pages, MANIFEST), 'outline');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain(`${key}: outline:`);
  });

  it('reports a removed animation frame as frames', () => {
    const pages = clean();
    const key = 'cat/tabby/walk_5';
    delete pageWith(pages, key).json.frames[key];
    const errors = rules(validateAtlasV2(pages, MANIFEST), 'frames');
    expect(errors.some((e) => e.startsWith(`${key}: frames:`))).toBe(true);
  });

  it('reports duplicate consecutive frames as static', () => {
    const key = 'cat/tabby/walk_1';
    const frames = buildFrames().map((f) =>
      f.key === key
        ? { ...f, image: buildFrames().find((g) => g.key === 'cat/tabby/walk_0').image }
        : f,
    );
    const pages = structuredClone(buildPages());
    const cats = pages.find((p) => p.name === 'cats-0');
    const packed = packPage(
      'cats-0',
      frames.filter((f) => FRAMES.find((d) => d.key === f.key).category === 'cat'),
      MANIFEST,
    );
    cats.image = packed.image;
    cats.json = packed.json;
    const errors = rules(validateAtlasV2(pages, MANIFEST), 'static');
    expect(errors.some((e) => e.startsWith(`${key}: static:`))).toBe(true);
  });

  it('reports mismatched size and pivot metadata', () => {
    const pages = clean();
    const key = 'cat/tabby/idle_0';
    const entry = pageWith(pages, key).json.frames[key];
    entry.sourceSize = { w: 16, h: 24 };
    entry.pivot = { x: 0, y: 0 };
    const errors = validateAtlasV2(pages, MANIFEST);
    expect(errors.some((e) => e.startsWith(`${key}: size:`))).toBe(true);
    expect(errors.some((e) => e.startsWith(`${key}: pivot:`))).toBe(true);
  });
});

describe('contact sheets', () => {
  // Rendering all six sheets is CPU-bound and slower than the 5 s default on a
  // loaded CI runner. Give the regeneration room to finish instead of timing
  // out before its byte comparison can report a real regression.
  it('regenerates the committed sheets byte-for-byte', () => {
    const sheets = buildSheets();
    expect(sheets.size).toBe(6);
    for (const [path, bytes] of sheets) expect(bytes.equals(readFileSync(path))).toBe(true);
  }, 60_000);
});
