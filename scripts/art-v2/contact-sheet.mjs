// Deterministic per-page contact sheets for every built v2 frame, in manifest order.
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { CanvasV2, tokenColor } from './canvas.mjs';
import { FRAMES, CATEGORIES } from './manifest.mjs';
import { buildAllManifestFrames } from './frames.mjs';

const GAP = 8;
const MARGIN = 8;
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

// Local PNG writer with a faster deflate level: sheets are large (561 frames)
// and must regenerate inside Vitest's 5s test timeout. Still deterministic.
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}
function encodeSheetPng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++)
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([
    SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 1 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * One source pixel over a sheet pixel, matching CanvasV2.blit's blend:
 * partial alpha composites (including destination alpha), full alpha
 * replaces, zero alpha leaves the ground untouched.
 */
export function compositePixel(sheetRgba, di, imageRgba, si) {
  const sa = imageRgba[si + 3];
  if (sa === 0) return;
  if (sa === 255) {
    for (let k = 0; k < 3; k++) sheetRgba[di + k] = imageRgba[si + k];
    sheetRgba[di + 3] = 255;
    return;
  }
  const t = sa / 255;
  const da = sheetRgba[di + 3];
  for (let k = 0; k < 3; k++)
    sheetRgba[di + k] = (imageRgba[si + k] * t + sheetRgba[di + k] * (1 - t)) & 255;
  sheetRgba[di + 3] = Math.round(sa + da * (1 - t));
}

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
    const cols = group.length > 200 ? 16 : 8;
    const scale = group.length > 200 ? 2 : maxW < 128 ? 4 : 2;
    const cellW = maxW * scale;
    const cellH = Math.max(...group.map((f) => f.image.h)) * scale;
    const rows = Math.ceil(group.length / cols);
    const w = MARGIN * 2 + cols * cellW + (cols - 1) * GAP;
    const h = MARGIN * 2 + rows * cellH + (rows - 1) * GAP;
    for (const [name, token] of GROUNDS) {
      const sheet = new CanvasV2(w, h);
      const [br, bg, bb] = tokenColor(token);
      for (let i = 0; i < sheet.rgba.length; i += 4) {
        sheet.rgba[i] = br;
        sheet.rgba[i + 1] = bg;
        sheet.rgba[i + 2] = bb;
        sheet.rgba[i + 3] = 255;
      }
      group.forEach(({ image }, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const dx = MARGIN + col * (cellW + GAP);
        const dy = MARGIN + row * (cellH + GAP);
        // Direct scaled copy avoids 561 temporary CanvasV2 allocations.
        for (let y = 0; y < image.h; y++) {
          const sy = dy + y * scale;
          for (let x = 0; x < image.w; x++) {
            const si = (y * image.w + x) * 4;
            const sx = dx + x * scale;
            for (let oy = 0; oy < scale; oy++) {
              const rowStart = (sy + oy) * sheet.w;
              for (let ox = 0; ox < scale; ox++)
                compositePixel(sheet.rgba, (rowStart + sx + ox) * 4, image.rgba, si);
            }
          }
        }
      });
      out.set(`${OUT}/${label}-sheet-${name}.png`, encodeSheetPng(w, h, sheet.rgba));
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
