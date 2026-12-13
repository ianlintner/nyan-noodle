/**
 * Zero-dependency builder for the v2 pixel bitmap font. Emits a tint-mask PNG
 * (white glyphs, transparent background) and AngelCode BMFont v3 XML.
 * Run `node scripts/font-v2/build.mjs [--sheet path.png]` to (re)write assets.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../art/core.mjs';
import { CELL_H, CELL_W, GLYPHS, X_ADVANCE } from './glyphs.mjs';

const OUT = new URL('../../apps/game/src/v2/assets/fonts/', import.meta.url);
const COLS = 16;
const ROWS = 6;
const SHEET_W = COLS * CELL_W;
const SHEET_H = ROWS * CELL_H;
const VISIBLE_W = 5;
const VISIBLE_H = 9;

function put(rgba, x, y, w, h, r, g, b, a) {
  const i = (y * w + x) * 4;
  rgba[i] = r;
  rgba[i + 1] = g;
  rgba[i + 2] = b;
  rgba[i + 3] = a;
}

/** Tight ink bounds of a glyph within the 5x9 visible part of its cell. */
function inkBounds(glyph) {
  let minX = VISIBLE_W;
  let maxX = -1;
  let minY = VISIBLE_H;
  let maxY = -1;
  glyph.forEach((row, y) => {
    if (y >= VISIBLE_H) return;
    for (let x = 0; x < VISIBLE_W; x++) {
      if (!(row & (1 << (4 - x)))) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  });
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Build the PNG sheet and BMFont XML entirely in memory. */
export function buildFontAssets() {
  const rgba = new Uint8Array(SHEET_W * SHEET_H * 4);
  const chars = [];
  for (let code = 32; code <= 126; code++) {
    const glyph = GLYPHS[code];
    if (!glyph) throw new Error(`Missing glyph ${code}`);
    const slot = code - 32;
    const sx = (slot % COLS) * CELL_W;
    const sy = Math.floor(slot / COLS) * CELL_H;
    glyph.forEach((row, y) => {
      for (let x = 0; x < VISIBLE_W; x++) {
        if (row & (1 << (4 - x))) put(rgba, sx + x, sy + y, SHEET_W, SHEET_H, 255, 255, 255, 255);
      }
    });
    const bounds = inkBounds(glyph);
    const attrs = bounds
      ? ` x="${sx + bounds.x}" y="${sy + bounds.y}" width="${bounds.w}" height="${bounds.h}"` +
        ` xoffset="${bounds.x}" yoffset="${bounds.y}"`
      : ' x="0" y="0" width="0" height="0" xoffset="0" yoffset="0"';
    chars.push(`    <char id="${code}"${attrs} xadvance="${X_ADVANCE}" />`);
  }
  const xml =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<font>\n' +
    '  <info face="nyan-pixel" size="7" bold="0" italic="0" charset="" unicode="0" ' +
    'stretchH="100" smooth="0" aa="0" padding="0,0,0,0" spacing="1,1" outline="0" />\n' +
    `  <common lineHeight="11" base="7" scaleW="${SHEET_W}" scaleH="${SHEET_H}" ` +
    'pages="1" packed="0" />\n' +
    '  <pages>\n    <page id="0" file="nyan-pixel.png" />\n  </pages>\n' +
    `  <chars count="${chars.length}">\n${chars.join('\n')}\n  </chars>\n</font>\n`;
  return { png: encodePng(SHEET_W, SHEET_H, rgba), xml };
}

/** DPR 1/2/3 sample sheet for reviewer vision inspection. */
function renderSample(png) {
  const reader = decodeRgba(png);
  const lines = [
    'NYAN NOODLE 0123456789',
    'The quick brown fox jumps',
    'over the lazy dog! 10/10',
    'Cart ~ menu (A) = OK',
  ];
  // 2x magnification keeps the DPR 1/2/3 specimens inspectable at native size.
  const scales = [2, 4, 6];
  const pad = 24;
  const maxChars = Math.max(...lines.map((line) => line.length));
  const w = Math.max(...scales.map((s) => pad * 2 + maxChars * CELL_W * s));
  const h = scales.reduce((sum, s) => sum + pad + lines.length * CELL_H * s, pad);
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(rgba, x, y, w, h, 23, 27, 54, 255);
  let oy = pad;
  for (const scale of scales) {
    lines.forEach((line, row) => {
      [...line].forEach((ch, col) => {
        const code = ch.charCodeAt(0);
        const slot = code - 32;
        if (slot < 0 || slot >= 95) return;
        const sx = (slot % COLS) * CELL_W;
        const sy = Math.floor(slot / COLS) * CELL_H;
        for (let y = 0; y < CELL_H; y++) {
          for (let x = 0; x < CELL_W; x++) {
            if (reader[((sy + y) * SHEET_W + sx + x) * 4 + 3] !== 255) continue;
            for (let dy = 0; dy < scale; dy++) {
              for (let dx = 0; dx < scale; dx++) {
                put(
                  rgba,
                  pad + (col * CELL_W + x) * scale + dx,
                  oy + (row * CELL_H + y) * scale + dy,
                  w,
                  h,
                  255,
                  243,
                  214,
                  255,
                );
              }
            }
          }
        }
      });
    });
    oy += pad + lines.length * CELL_H * scale;
  }
  return encodePng(w, h, rgba);
}

function decodeRgba(png) {
  // The sample builder only needs the raw RGBA layer of our own filter-0 PNG.
  let off = 8;
  const idat = [];
  let w = 0;
  let h = 0;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') {
      w = png.readUInt32BE(off + 8);
      h = png.readUInt32BE(off + 12);
    } else if (type === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    out.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  return out;
}

function writeOutputs() {
  const { png, xml } = buildFontAssets();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(new URL('nyan-pixel.png', OUT), png);
  writeFileSync(new URL('nyan-pixel.xml', OUT), xml);
  const sheet = process.argv.indexOf('--sheet');
  if (sheet >= 0 && process.argv[sheet + 1]) {
    const target = process.argv[sheet + 1];
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, renderSample(png));
  }
  process.stdout.write(`nyan-pixel: ${png.length} bytes PNG, ${xml.length} bytes XML\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeOutputs();
