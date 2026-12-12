// Check that piece PNGs use only palette v2 colours at alpha 0 or 255.
import { readFileSync } from 'node:fs';
import { decodePng } from '../art/core.mjs';
import { PALETTE_V2 } from './canvas.mjs';
import { pixelHex } from './outline.mjs';

const ALLOWED = new Set(Object.values(PALETTE_V2).map((h) => h.replace('#', '').toLowerCase()));

/** @returns {Array<{x:number,y:number,hex:string,alpha:number}>} at most 20 offenders */
export function offPalettePixels(image, rect = { x: 0, y: 0, w: image.w, h: image.h }) {
  const out = [];
  const { x, y, w, h } = rect;
  for (let py = y; py < y + h; py++)
    for (let px = x; px < x + w; px++) {
      const i = (py * image.w + px) * 4;
      const a = image.rgba[i + 3];
      const hex = pixelHex(image.rgba, i).slice(1);
      if ((a !== 0 && a !== 255) || (a !== 0 && !ALLOWED.has(hex))) {
        out.push({ x: px, y: py, hex: `#${hex}`, alpha: a });
        if (out.length === 20) return out;
      }
    }
  return out;
}

if (process.argv[1]?.endsWith('palette-check.mjs')) {
  let bad = false;
  for (const path of process.argv.slice(2)) {
    const offenders = offPalettePixels(decodePng(readFileSync(path)));
    if (offenders.length) {
      bad = true;
      console.error(`${path}: ${offenders.length} off-palette pixel(s)`, offenders.slice(0, 5));
    } else console.info(`${path}: ok`);
  }
  process.exit(bad ? 1 : 0);
}
