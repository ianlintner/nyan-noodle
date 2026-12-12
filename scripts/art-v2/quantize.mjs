// Downsample an image to palette v2 using CIEDE2000 nearest-token snapping.
import { hexToRgb } from '../art/core.mjs';
import { PALETTE_V2, TOKENS_V2, tokenColor } from './canvas.mjs';

const RGB_LIST = TOKENS_V2.map((t) => tokenColor(t));
const LAB_LIST = RGB_LIST.map(([r, g, b]) => srgbToLab(r, g, b));

function srgbToLinear(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** sRGB (D65) -> CIE L*a*b*, matching the standard transfer function. */
export function srgbToLab(r, g, b) {
  const [xr, yr, zr] = [
    (0.4124564 * srgbToLinear(r) + 0.3575761 * srgbToLinear(g) + 0.1804375 * srgbToLinear(b)) /
      0.95047,
    (0.2126729 * srgbToLinear(r) + 0.7151522 * srgbToLinear(g) + 0.072175 * srgbToLinear(b)) / 1.0,
    (0.0193339 * srgbToLinear(r) + 0.119192 * srgbToLinear(g) + 0.9503041 * srgbToLinear(b)) /
      1.08883,
  ];
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : t * (841 / 108) + 4 / 29);
  const fx = f(xr),
    fy = f(yr),
    fz = f(zr);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIEDE2000 with kL = kC = kH = 1. */
export function ciede2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  let h1p = C1p === 0 ? 0 : (Math.atan2(b1, a1p) * 180) / Math.PI;
  let h2p = C2p === 0 ? 0 : (Math.atan2(b2, a2p) * 180) / Math.PI;
  // CIEDE2000 requires h' in [0, 360); atan2 returns (-180, 180].
  if (h1p < 0) h1p += 360;
  if (h2p < 0) h2p += 360;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = h2p - h1p;
  if (C1p * C2p !== 0) {
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360;
    hbp /= 2;
  }
  const T =
    1 -
    0.17 * Math.cos(((hbp - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hbp * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hbp + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hbp - 63) * Math.PI) / 180);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin((2 * dTheta * Math.PI) / 180) * Rc;
  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh),
  );
}

/** Nearest of the 48 tokens by CIEDE2000; ties resolve to the earlier token. */
export function snapLab(r, g, b) {
  const lab = srgbToLab(r, g, b);
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < LAB_LIST.length; i++) {
    const d = ciede2000(lab, LAB_LIST[i]);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = i;
    }
  }
  return TOKENS_V2[best];
}

/**
 * Downsample to floor(w/cell) x floor(h/cell): a cell is transparent if fewer than
 * half its pixels have alpha >= 128; otherwise its most frequent opaque RGB (ties go
 * to the lowest 24-bit value) snaps to the nearest palette v2 token.
 */
export function quantize(image, cell) {
  if (!Number.isInteger(cell) || cell < 1) throw new Error('cell must be a positive integer');
  const w = Math.floor(image.w / cell);
  const h = Math.floor(image.h / cell);
  const rgba = new Uint8Array(w * h * 4);
  for (let cy = 0; cy < h; cy++)
    for (let cx = 0; cx < w; cx++) {
      const counts = new Map();
      let solid = 0;
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell; x++) {
          const s = ((cy * cell + y) * image.w + cx * cell + x) * 4;
          if (image.rgba[s + 3] < 128) continue;
          solid++;
          const key = (image.rgba[s] << 16) | (image.rgba[s + 1] << 8) | image.rgba[s + 2];
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      if (solid < (cell * cell) / 2) continue;
      let pick = Infinity;
      let pickCount = -1;
      for (const [key, n] of counts)
        if (n > pickCount || (n === pickCount && key < pick)) {
          pick = key;
          pickCount = n;
        }
      const token = snapLab((pick >> 16) & 255, (pick >> 8) & 255, pick & 255);
      const [r, g, b] = hexToRgb(PALETTE_V2[token]);
      const d = (cy * w + cx) * 4;
      rgba.set([r, g, b, 255], d);
    }
  return { w, h, rgba };
}
