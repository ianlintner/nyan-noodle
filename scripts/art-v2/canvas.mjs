// RGBA canvas addressed by PALETTE_V2 tokens. Independent of the classic indexed Canvas.
import { loadPaletteV2 } from './palette.mjs';
import { hexToRgb } from '../art/core.mjs';

export const PALETTE_V2 = loadPaletteV2();
export const TOKENS_V2 = Object.keys(PALETTE_V2);
const RGB = Object.fromEntries(TOKENS_V2.map((t) => [t, hexToRgb(PALETTE_V2[t])]));

export function tokenColor(token) {
  const rgb = RGB[token];
  if (!rgb) throw new Error(`Unknown palette v2 token: ${token}`);
  return rgb;
}

export class CanvasV2 {
  constructor(w, h, rgba) {
    this.w = w;
    this.h = h;
    this.rgba = rgba ?? new Uint8Array(w * h * 4);
  }

  static from(image) {
    return new CanvasV2(image.w, image.h, image.rgba);
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  at(x, y) {
    if (!this.inside(x, y)) return [0, 0, 0, 0];
    const i = (y * this.w + x) * 4;
    return [this.rgba[i], this.rgba[i + 1], this.rgba[i + 2], this.rgba[i + 3]];
  }

  /** Set a pixel to a token at full alpha; null clears it. */
  set(x, y, token) {
    if (!this.inside(x, y)) return this;
    const i = (y * this.w + x) * 4;
    if (token == null) {
      this.rgba[i] = this.rgba[i + 1] = this.rgba[i + 2] = this.rgba[i + 3] = 0;
      return this;
    }
    const [r, g, b] = tokenColor(token);
    this.rgba[i] = r;
    this.rgba[i + 1] = g;
    this.rgba[i + 2] = b;
    this.rgba[i + 3] = 255;
    return this;
  }

  /** Set a pixel from raw channels (for blended light in stills). */
  setRgba(x, y, r, g, b, a = 255) {
    if (!this.inside(x, y)) return this;
    const i = (y * this.w + x) * 4;
    this.rgba[i] = r & 255;
    this.rgba[i + 1] = g & 255;
    this.rgba[i + 2] = b & 255;
    this.rgba[i + 3] = a & 255;
    return this;
  }

  rect(x, y, w, h, token) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, token);
    return this;
  }

  /** Fill an elliptical disc, using a half-pixel-biased distance test. */
  ellipse(cx, cy, rx, ry, token) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / (rx + 0.5);
        const dy = (y - cy) / (ry + 0.5);
        if (dx * dx + dy * dy <= 1) this.set(x, y, token);
      }
    return this;
  }

  /** Draw ASCII art rows; '.'/' ' are transparent, other chars map through legend. */
  bitmap(x0, y0, rows, legend) {
    rows.forEach((row, j) => {
      [...row].forEach((ch, i) => {
        if (ch === '.' || ch === ' ') return;
        const token = legend[ch];
        if (!token) throw new Error(`Bitmap char '${ch}' missing from legend`);
        this.set(x0 + i, y0 + j, token);
      });
    });
    return this;
  }

  /** Overlay another image (non-transparent pixels win). */
  blit(source, dx = 0, dy = 0) {
    const image =
      source instanceof CanvasV2 ? { w: source.w, h: source.h, rgba: source.rgba } : source;
    for (let y = 0; y < image.h; y++)
      for (let x = 0; x < image.w; x++) {
        const s = (y * image.w + x) * 4;
        const a = image.rgba[s + 3];
        if (a === 0 || !this.inside(x + dx, y + dy)) continue;
        if (a === 255) {
          const d = ((y + dy) * this.w + x + dx) * 4;
          this.rgba[d] = image.rgba[s];
          this.rgba[d + 1] = image.rgba[s + 1];
          this.rgba[d + 2] = image.rgba[s + 2];
          this.rgba[d + 3] = 255;
        } else {
          const [r, g, b, da] = this.at(x + dx, y + dy);
          const t = a / 255;
          this.setRgba(
            x + dx,
            y + dy,
            image.rgba[s] * t + r * (1 - t),
            image.rgba[s + 1] * t + g * (1 - t),
            image.rgba[s + 2] * t + b * (1 - t),
            Math.round(a + da * (1 - t)),
          );
        }
      }
    return this;
  }

  clone() {
    return new CanvasV2(this.w, this.h, this.rgba.slice());
  }

  flipX() {
    const out = new CanvasV2(this.w, this.h);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const s = (y * this.w + x) * 4;
        const d = (y * this.w + this.w - 1 - x) * 4;
        out.rgba.set(this.rgba.subarray(s, s + 4), d);
      }
    return out;
  }

  /** Nearest-neighbour scale by an integer factor. */
  scale(factor) {
    if (!Number.isInteger(factor) || factor < 1) throw new Error('scale needs a positive integer');
    const out = new CanvasV2(this.w * factor, this.h * factor);
    for (let y = 0; y < out.h; y++)
      for (let x = 0; x < out.w; x++) {
        const s = (Math.floor(y / factor) * this.w + Math.floor(x / factor)) * 4;
        out.rgba.set(this.rgba.subarray(s, s + 4), (y * out.w + x) * 4);
      }
    return out;
  }

  toImage() {
    return { w: this.w, h: this.h, rgba: this.rgba.slice() };
  }
}
