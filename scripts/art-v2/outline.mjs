// Outline rule helpers shared by the art-v2 checks and tests.
import { PALETTE_V2 } from './canvas.mjs';

const OK = new Set(
  ['ink', 'outline', 'charcoalFur'].map((t) => PALETTE_V2[t].replace('#', '').toLowerCase()),
);

export function isOutlineColor(hex) {
  return OK.has(String(hex).toLowerCase().replace(/^#/, ''));
}

export function pixelHex(rgba, i) {
  return (
    '#' + [rgba[i], rgba[i + 1], rgba[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')
  );
}

export function isOpaque(rgba, i) {
  return rgba[i + 3] === 255;
}

/** Perimeter pixels: opaque pixels with a transparent 4-neighbour or on the frame edge. */
export function perimeter(image, rect = { x: 0, y: 0, w: image.w, h: image.h }) {
  const out = [];
  const { x, y, w, h } = rect;
  const solid = (px, py) => {
    if (px < 0 || py < 0 || px >= image.w || py >= image.h) return false;
    return isOpaque(image.rgba, (py * image.w + px) * 4);
  };
  for (let py = y; py < y + h; py++)
    for (let px = x; px < x + w; px++) {
      const i = (py * image.w + px) * 4;
      if (!isOpaque(image.rgba, i)) continue;
      if (
        px === 0 ||
        py === 0 ||
        px === image.w - 1 ||
        py === image.h - 1 ||
        !solid(px - 1, py) ||
        !solid(px + 1, py) ||
        !solid(px, py - 1) ||
        !solid(px, py + 1)
      )
        out.push({ x: px, y: py, i });
    }
  return out;
}

/** Fraction of perimeter pixels that are ink, outline or charcoalFur (1 with no perimeter). */
export function outlineShare(image, rect) {
  const edge = perimeter(image, rect);
  if (edge.length === 0) return 1;
  const good = edge.filter((p) => isOutlineColor(pixelHex(image.rgba, p.i))).length;
  return good / edge.length;
}
