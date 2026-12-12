// Deterministic 4x contact sheets for every built v2 frame, in manifest order.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../art/core.mjs';
import { CanvasV2 } from './canvas.mjs';
import { FRAMES } from './manifest.mjs';
import { tabbyFrames } from './rig/tabby.mjs';
import { bowlFrames } from './pieces/bowl.mjs';
import { cartFrames } from './pieces/cartCorner.mjs';

const SCALE = 4;
const GAP = 8;
const MARGIN = 8;
const COLS = 8;
const OUT = 'docs/art/sheets';

/** Every frame builder, ordered by the shared manifest table. */
export function orderedFrames() {
  const built = new Map(
    [...tabbyFrames(), ...bowlFrames(), ...cartFrames()].map((f) => [f.key, f.image]),
  );
  return FRAMES.map((def) => {
    const image = built.get(def.key);
    if (!image) throw new Error(`No built frame for ${def.key}`);
    return { key: def.key, image };
  });
}

/** @returns {Map<string,Buffer>} output path -> PNG bytes for both grounds. */
export function buildSheets() {
  const frames = orderedFrames();
  const cellW = Math.max(...frames.map((f) => f.image.w)) * SCALE;
  const cellH = Math.max(...frames.map((f) => f.image.h)) * SCALE;
  const rows = Math.ceil(frames.length / COLS);
  const w = MARGIN * 2 + COLS * cellW + (COLS - 1) * GAP;
  const h = MARGIN * 2 + rows * cellH + (rows - 1) * GAP;
  const out = new Map();
  for (const [name, token] of [
    ['cream', 'cream'],
    ['night', 'nightBlue'],
  ]) {
    const sheet = new CanvasV2(w, h);
    sheet.rect(0, 0, w, h, token);
    frames.forEach(({ image }, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      sheet.blit(
        CanvasV2.from(image).scale(SCALE),
        MARGIN + col * (cellW + GAP),
        MARGIN + row * (cellH + GAP),
      );
    });
    out.set(`${OUT}/spike-sheet-${name}.png`, encodePng(w, h, sheet.rgba));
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
