// Art-v2 atlas lint rules. Exports validateAtlasV2(pages, manifest).
import { readFileSync } from 'node:fs';
import { decodePng } from '../art/core.mjs';
import { offPalettePixels } from './palette-check.mjs';
import { outlineShare } from './outline.mjs';
import { checkProvenance } from './provenance.mjs';
import { FRAMES, CATEGORIES, ANIMATIONS } from './manifest.mjs';
import { OUT_DIR } from './build.mjs';

const MIN_OUTLINE = 0.95;
const round6 = (n) => Math.round(n * 1e6) / 1e6;

/** True when a frame's metadata describes a rectangle that can be restored. */
function usableGeometry(entry, def, image) {
  const rect = entry?.frame;
  const sourceSize = entry?.sourceSize;
  const source = entry?.spriteSourceSize;
  if (!rect || !Number.isInteger(rect.x) || !Number.isInteger(rect.y)) return false;
  if (!(rect.w > 0) || !(rect.h > 0)) return false;
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > image.w || rect.y + rect.h > image.h)
    return false;
  if (!sourceSize || !(sourceSize.w > 0) || !(sourceSize.h > 0)) return false;
  if (!source || !(source.w > 0) || !(source.h > 0)) return false;
  if (
    source.x < 0 ||
    source.y < 0 ||
    source.x + source.w > sourceSize.w ||
    source.y + source.h > sourceSize.h
  )
    return false;
  return true;
}

/** Restore a packed frame's rectangle to its untrimmed source size. */
function restoreSource(image, entry) {
  const { w, h } = entry.sourceSize;
  const rect = entry.frame;
  const source = entry.spriteSourceSize;
  const out = { w, h, rgba: new Uint8Array(w * h * 4) };
  for (let y = 0; y < rect.h; y++)
    for (let x = 0; x < rect.w; x++) {
      const s = ((rect.y + y) * image.w + rect.x + x) * 4;
      const dx = x + source.x;
      const dy = y + source.y;
      if (dx >= w || dy >= h) continue;
      const d = (dy * w + dx) * 4;
      out.rgba[d] = image.rgba[s];
      out.rgba[d + 1] = image.rgba[s + 1];
      out.rgba[d + 2] = image.rgba[s + 2];
      out.rgba[d + 3] = image.rgba[s + 3];
    }
  return out;
}

const samePixels = (a, b) =>
  a.w === b.w && a.h === b.h && Buffer.compare(Buffer.from(a.rgba), Buffer.from(b.rgba)) === 0;

/**
 * Lint packed atlas pages against the shared manifest.
 * @param {{name:string,image:{w:number,h:number,rgba:Uint8Array},json:object}[]} pages
 * @param {{FRAMES:object[],CATEGORIES:object,ANIMATIONS:object}} manifest
 * @returns {string[]} errors formatted `<frame key>: <rule>: <detail>`
 */
export function validateAtlasV2(pages, manifest) {
  const errors = [];
  const add = (key, rule, detail) => errors.push(`${key}: ${rule}: ${detail}`);
  const found = new Map();
  for (const page of pages) {
    for (const [key, entry] of Object.entries(page.json.frames)) {
      if (found.has(key))
        add(key, 'frames', `duplicate on ${found.get(key).page} and ${page.name}`);
      else found.set(key, { page, entry });
    }
  }

  // Per-frame pixel and metadata rules, in manifest order for stable output.
  for (const def of manifest.FRAMES) {
    const at = found.get(def.key);
    if (!at) {
      add(def.key, 'frames', 'frame is missing from the packed pages');
      continue;
    }
    const { page, entry } = at;
    const rect = entry.frame;
    const image = page.image;
    const sourceSize = entry.sourceSize;
    const source = entry.spriteSourceSize;
    const trimmed = !!manifest.CATEGORIES[def.category]?.trimmed;

    if (!sourceSize || sourceSize.w !== def.w || sourceSize.h !== def.h)
      add(
        def.key,
        'size',
        `sourceSize ${JSON.stringify(sourceSize)} != ${JSON.stringify({ w: def.w, h: def.h })}`,
      );
    if (!source || !rect || source.w !== rect.w || source.h !== rect.h)
      add(
        def.key,
        'size',
        `frame ${rect ? `${rect.w}x${rect.h}` : 'missing'} != spriteSourceSize ${source ? `${source.w}x${source.h}` : 'missing'}`,
      );

    // Geometry invariants: a trim rect must fit its source, and an untrimmed
    // frame's packed rect must fill that source exactly.
    if (
      source &&
      (source.x < 0 ||
        source.y < 0 ||
        source.x + source.w > (sourceSize?.w ?? -1) ||
        source.y + source.h > (sourceSize?.h ?? -1))
    )
      add(
        def.key,
        'size',
        `spriteSourceSize ${JSON.stringify(source)} is outside sourceSize ${JSON.stringify(sourceSize)}`,
      );
    if (
      !trimmed &&
      sourceSize &&
      rect &&
      sourceSize.w > 0 &&
      sourceSize.h > 0 &&
      (rect.w !== sourceSize.w || rect.h !== sourceSize.h)
    )
      add(
        def.key,
        'size',
        `untrimmed frame ${rect.w}x${rect.h} does not fill sourceSize ${sourceSize.w}x${sourceSize.h}`,
      );

    const pivot = def.pivot ? { x: round6(def.pivot.x), y: round6(def.pivot.y) } : null;
    const got = entry.pivot ?? null;
    if (
      (pivot === null && got !== null) ||
      (pivot !== null && (!got || got.x !== pivot.x || got.y !== pivot.y))
    )
      add(def.key, 'pivot', `pivot ${JSON.stringify(got)} != ${JSON.stringify(pivot)}`);

    const geometryOk = usableGeometry(entry, def, image);
    if (!geometryOk) {
      if (!rect) add(def.key, 'size', 'frame rect is missing');
      else if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > image.w || rect.y + rect.h > image.h)
        add(def.key, 'size', `frame rect ${JSON.stringify(rect)} is outside ${page.name}`);
      else if (!sourceSize || !(sourceSize.w > 0) || !(sourceSize.h > 0))
        add(
          def.key,
          'size',
          `sourceSize ${JSON.stringify(sourceSize)} != ${JSON.stringify({ w: def.w, h: def.h })}`,
        );
      else add(def.key, 'size', `frame rect or spriteSourceSize has invalid geometry`);
      continue;
    }

    if (!/^fx\/(glow_|light_)/.test(def.key)) {
      const bad = offPalettePixels(image, rect);
      if (bad.length)
        add(
          def.key,
          'palette',
          `${bad.length} off-palette pixel(s), first at (${bad[0].x}, ${bad[0].y}) ${bad[0].hex}`,
        );
    }

    if (manifest.CATEGORIES[def.category]?.outlined) {
      const share = outlineShare(image, rect);
      if (share < MIN_OUTLINE) add(def.key, 'outline', `outline share ${share.toFixed(3)} < 0.95`);
    }
  }

  // Animation frame lists: group by the coat prefix before `<anim>_<n>`.
  const groups = new Set();
  for (const def of manifest.FRAMES) {
    const match = /^(cat\/[^/]+)\/(\w+)_(\d+)$/.exec(def.key);
    if (!match || !(match[2] in manifest.ANIMATIONS)) continue;
    const [, prefix, anim] = match;
    const group = `${prefix}/${anim}`;
    if (groups.has(group)) continue;
    groups.add(group);
    const count = manifest.ANIMATIONS[anim];
    for (let i = 0; i < count; i++) {
      const key = `${group}_${i}`;
      if (found.has(key)) continue;
      add(key, 'frames', `${anim} is missing frame ${i} of ${count}`);
    }
    for (const key of found.keys()) {
      if (!key.startsWith(`${group}_`)) continue;
      if (!/^\d+$/.test(key.slice(group.length + 1))) continue;
      if (Number(key.slice(group.length + 1)) >= count)
        add(key, 'frames', `${anim} has ${count} numbered frames; index is out of range`);
    }
  }

  // A packed key absent from the manifest is an untracked frame.
  const declared = new Set(manifest.FRAMES.map((d) => d.key));
  for (const key of found.keys())
    if (!declared.has(key)) add(key, 'frames', 'packed key is not in the manifest');

  // Consecutive animation frames must differ after restoring to source size.
  const restored = new Map();
  for (const [key, at] of found)
    if (usableGeometry(at.entry, { key }, at.page.image))
      restored.set(key, restoreSource(at.page.image, at.entry));
  for (const def of manifest.FRAMES) {
    const match = /^(cat\/[^/]+)\/(\w+)_(\d+)$/.exec(def.key);
    if (!match || !(match[2] in manifest.ANIMATIONS)) continue;
    const i = Number(match[3]);
    if (i === 0 || i >= manifest.ANIMATIONS[match[2]]) continue;
    const prevKey = `${match[1]}/${match[2]}_${i - 1}`;
    if (!found.has(def.key) || !found.has(prevKey)) continue;
    if (!restored.has(def.key) || !restored.has(prevKey)) continue;
    if (samePixels(restored.get(def.key), restored.get(prevKey)))
      add(def.key, 'static', `identical to ${prevKey} after restoring to source size`);
  }

  for (const problem of checkProvenance()) add('manifest', 'provenance', problem);
  return errors;
}

/** Read the committed atlas pages from disk (also used by the CLI). */
export function loadCommittedPages() {
  const pages = [];
  for (const def of FRAMES) {
    const name = CATEGORIES[def.category].page;
    if (pages.some((p) => p.name === name)) continue;
    pages.push({
      name,
      image: decodePng(readFileSync(`${OUT_DIR}/${name}.png`)),
      json: JSON.parse(readFileSync(`${OUT_DIR}/${name}.json`, 'utf8')),
    });
  }
  return pages;
}

if (process.argv[1]?.endsWith('validate.mjs')) {
  const manifest = { FRAMES, CATEGORIES, ANIMATIONS };
  const pages = loadCommittedPages();
  const errors = validateAtlasV2(pages, manifest);
  for (const error of errors) console.error(error);
  console.info(`art2:validate: ${errors.length} error(s) across ${pages.length} page(s)`);
  process.exit(errors.length ? 1 : 0);
}
