// Deterministic v2 atlas build: code-drawn frames -> packed PNG + JSON Hash pages.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../art/core.mjs';
import { FRAMES, CATEGORIES, ANIMATIONS } from './manifest.mjs';
import { packPage } from './pack-atlas.mjs';
import { buildAllManifestFrames } from './frames.mjs';

export const MANIFEST = { FRAMES, CATEGORIES, ANIMATIONS };
export const OUT_DIR = 'apps/game/src/v2/assets/atlases';

/** Freshly built frames, in shared-table order. */
export function buildFrames() {
  return buildAllManifestFrames();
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
