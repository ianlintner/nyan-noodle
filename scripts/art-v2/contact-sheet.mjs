// Deterministic per-page contact sheets for every built v2 frame, in manifest order.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../art/core.mjs';
import { CanvasV2 } from './canvas.mjs';
import { FRAMES, CATEGORIES } from './manifest.mjs';
import { buildAllManifestFrames } from './frames.mjs';

const GAP = 8;
const MARGIN = 8;
const COLS = 8;
const OUT = 'docs/art/sheets';
const PAGES = [
  ['cats', 'cats-0'],
  ['world', 'world-0'],
  ['ui-food', 'ui-food-0'],
];
const GROUNDS = [
  ['cream', 'cream'],
  ['night', 'nightBlue'],
];

/** Every frame builder, ordered by the shared manifest table. */
export function orderedFrames() {
  return buildAllManifestFrames();
}

/** @returns {Map<string,Buffer>} output path -> PNG bytes for both grounds. */
export function buildSheets() {
  const frames = orderedFrames();
  const out = new Map();
  for (const [label, pageName] of PAGES) {
    const group = frames.filter(({ key }) => {
      const def = FRAMES.find((f) => f.key === key);
      return CATEGORIES[def.category].page === pageName;
    });
    if (!group.length) continue;
    const maxW = Math.max(...group.map((f) => f.image.w));
    const scale = maxW < 128 ? 4 : 2;
    const cellW = maxW * scale;
    const cellH = Math.max(...group.map((f) => f.image.h)) * scale;
    const rows = Math.ceil(group.length / COLS);
    const w = MARGIN * 2 + COLS * cellW + (COLS - 1) * GAP;
    const h = MARGIN * 2 + rows * cellH + (rows - 1) * GAP;
    for (const [name, token] of GROUNDS) {
      const sheet = new CanvasV2(w, h);
      sheet.rect(0, 0, w, h, token);
      group.forEach(({ image }, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        sheet.blit(
          CanvasV2.from(image).scale(scale),
          MARGIN + col * (cellW + GAP),
          MARGIN + row * (cellH + GAP),
        );
      });
      out.set(`${OUT}/${label}-sheet-${name}.png`, encodePng(w, h, sheet.rgba));
    }
  }
  return out;
}

if (process.argv[1]?.endsWith('contact-sheet.mjs')) {
  const outputs = buildSheets();
  for (const [path, buf] of outputs) {
    mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
    writeFileSync(path, buf);
  }
  console.info(`wrote ${outputs.size} sheets`);
}
