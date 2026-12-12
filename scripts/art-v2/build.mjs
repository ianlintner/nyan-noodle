// Deterministic v2 atlas build: code-drawn frames -> packed PNG + JSON Hash pages.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../art/core.mjs';
import { FRAMES, CATEGORIES, ANIMATIONS } from './manifest.mjs';
import { packPage } from './pack-atlas.mjs';
import { tabbyFrames } from './rig/tabby.mjs';
import { bowlFrames } from './pieces/bowl.mjs';
import { cartFrames } from './pieces/cartCorner.mjs';

export const MANIFEST = { FRAMES, CATEGORIES, ANIMATIONS };
export const OUT_DIR = 'apps/game/src/v2/assets/atlases';

/** Freshly built frames, in shared-table order. The rig and pieces are unchanged. */
export function buildFrames() {
  const byKey = new Map(
    [...tabbyFrames(), ...bowlFrames(), ...cartFrames()].map((f) => [f.key, f.image]),
  );
  return FRAMES.map((def) => {
    const image = byKey.get(def.key);
    if (!image) throw new Error(`No built frame for ${def.key}`);
    if (image.w !== def.w || image.h !== def.h)
      throw new Error(`Frame ${def.key} is ${image.w}x${image.h}, expected ${def.w}x${def.h}`);
    return { key: def.key, image };
  });
}

/** @returns {{name:string,image:object,json:object}[]} the three packed pages. */
export function buildPages() {
  const pages = new Map();
  for (const def of FRAMES) {
    const page = CATEGORIES[def.category].page;
    if (!pages.has(page)) pages.set(page, []);
  }
  const frames = buildFrames();
  for (const frame of frames) {
    const key = frame.key;
    const def = FRAMES.find((f) => f.key === key);
    pages.get(CATEGORIES[def.category].page).push(frame);
  }
  return [...pages].map(([name, group]) => packPage(name, group, MANIFEST));
}

/** @returns {Map<string,Buffer>} output path -> file bytes. */
export function buildAtlases() {
  const out = new Map();
  for (const page of buildPages()) {
    out.set(`${OUT_DIR}/${page.name}.png`, encodePng(page.image.w, page.image.h, page.image.rgba));
    out.set(`${OUT_DIR}/${page.name}.json`, Buffer.from(`${JSON.stringify(page.json, null, 2)}\n`));
  }
  return out;
}

if (process.argv[1]?.endsWith('build.mjs')) {
  const outputs = buildAtlases();
  for (const [path, buf] of outputs) {
    mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
    writeFileSync(path, buf);
  }
  console.info(`wrote ${outputs.size} files`);
}
