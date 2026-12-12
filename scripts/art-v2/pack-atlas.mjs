// Deterministic shelf packer for v2 atlases. Produces Phaser JSON Hash pages.
const PAGES = [64, 128, 256, 512, 1024];
const APP = 'nyan-noodle/scripts/art-v2/build.mjs';

/** Repeat edge pixels `n` px outward on every side (transparent stays transparent). */
function extrude(image, n) {
  const { w, h, rgba } = image;
  const out = new Uint8Array((w + 2 * n) * (h + 2 * n) * 4);
  const at = (x, y) => {
    const sx = Math.max(0, Math.min(w - 1, x));
    const sy = Math.max(0, Math.min(h - 1, y));
    const s = (sy * w + sx) * 4;
    const d = ((y + n) * (w + 2 * n) + x + n) * 4;
    if (rgba[s + 3] === 0) return;
    out[d] = rgba[s];
    out[d + 1] = rgba[s + 1];
    out[d + 2] = rgba[s + 2];
    out[d + 3] = rgba[s + 3];
  };
  for (let y = -n; y < h + n; y++) for (let x = -n; x < w + n; x++) at(x, y);
  return { w: w + 2 * n, h: h + 2 * n, rgba: out };
}

/** Wrap an image in a transparent border of `n` px on every side. */
function pad(image, n) {
  const { w, h, rgba } = image;
  const W = w + 2 * n;
  const out = new Uint8Array(W * (h + 2 * n) * 4);
  for (let y = 0; y < h; y++)
    out.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), ((y + n) * W + n) * 4);
  return { w: W, h: h + 2 * n, rgba: out };
}

/** Crop to the opaque bounding box; returns the image and the trim offset/size. */
function trim(image) {
  const { w, h, rgba } = image;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (rgba[(y * w + x) * 4 + 3] !== 0) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { image, offset: { x: 0, y: 0, w, h } };
  const tw = x1 - x0 + 1;
  const th = y1 - y0 + 1;
  const out = new Uint8Array(tw * th * 4);
  for (let y = 0; y < th; y++)
    out.set(rgba.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + tw) * 4), y * tw * 4);
  return { image: { w: tw, h: th, rgba: out }, offset: { x: x0, y: y0, w: tw, h: th } };
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/**
 * Pack one page of already-built frames.
 * @param {string} name page name, e.g. 'cats-0'
 * @param {{key:string,image:{w:number,h:number,rgba:Uint8Array}}[]} frames
 * @param {{FRAMES:object[],CATEGORIES:object,ANIMATIONS:object}} manifest
 * @returns {{name:string,image:{w:number,h:number,rgba:Uint8Array},json:object}}
 */
export function packPage(name, frames, manifest) {
  const meta = new Map(manifest.FRAMES.map((f) => [f.key, f]));
  const prepared = frames.map((frame) => {
    const def = meta.get(frame.key);
    if (!def) throw new Error(`Frame ${frame.key} is not in the manifest`);
    const category = manifest.CATEGORIES[def.category];
    if (!category || category.page !== name)
      throw new Error(`Frame ${frame.key} does not belong to page ${name}`);
    const trimmed = category.trimmed ? trim(frame.image) : { image: frame.image, offset: null };
    const padPx = category.extruded ? 2 : 1;
    const image = category.extruded ? extrude(trimmed.image, 2) : pad(trimmed.image, 1);
    return { frame, def, category, image, trimmed: trimmed.offset, padPx };
  });

  // Shelf packing: tallest first, ties by key, left to right.
  const sorted = [...prepared].sort(
    (a, b) => b.image.h - a.image.h || a.frame.key.localeCompare(b.frame.key),
  );
  const size = PAGES.find((side) => {
    // A frame wider or taller than the candidate page can never fit anywhere.
    if (prepared.some((p) => p.image.w > side || p.image.h > side)) return false;
    let x = 0;
    let y = 0;
    let shelfH = 0;
    for (const p of sorted) {
      if (x + p.image.w > side) {
        x = 0;
        y += shelfH;
        shelfH = 0;
      }
      if (y + p.image.h > side) return false;
      x += p.image.w;
      shelfH = Math.max(shelfH, p.image.h);
    }
    return true;
  });
  if (!size) throw new Error(`Page ${name} does not fit in ${PAGES.at(-1)}x${PAGES.at(-1)}`);

  const rgba = new Uint8Array(size * size * 4);
  const placed = new Map();
  let x = 0;
  let y = 0;
  let shelfH = 0;
  for (const p of sorted) {
    if (x + p.image.w > size) {
      x = 0;
      y += shelfH;
      shelfH = 0;
    }
    for (let row = 0; row < p.image.h; row++)
      rgba.set(
        p.image.rgba.subarray(row * p.image.w * 4, (row + 1) * p.image.w * 4),
        ((y + row) * size + x) * 4,
      );
    placed.set(p.frame.key, {
      x,
      y,
      image: p.image,
      // JSON Hash frame rects exclude padding/extrusion. The image is already
      // cropped, so the trim offset belongs only in spriteSourceSize.
      innerX: x + p.padPx,
      innerY: y + p.padPx,
      innerW: p.trimmed ? p.trimmed.w : p.def.w,
      innerH: p.trimmed ? p.trimmed.h : p.def.h,
    });
    x += p.image.w;
    shelfH = Math.max(shelfH, p.image.h);
  }

  const json = {
    frames: {},
    meta: {
      app: APP,
      version: '2',
      image: `${name}.png`,
      format: 'RGBA8888',
      size: { w: size, h: size },
      scale: '1',
    },
  };
  // JSON frame order follows the manifest table, not the packing order.
  const order = new Map(manifest.FRAMES.map((f, i) => [f.key, i]));
  for (const p of [...prepared].sort(
    (a, b) => (order.get(a.frame.key) ?? 0) - (order.get(b.frame.key) ?? 0),
  )) {
    const def = p.def;
    const at = placed.get(def.key);
    const sourceSize = { w: def.w, h: def.h };
    const entry = {
      frame: { x: at.innerX, y: at.innerY, w: at.innerW, h: at.innerH },
      rotated: false,
      trimmed: !!p.trimmed,
      spriteSourceSize: p.trimmed
        ? { x: p.trimmed.x, y: p.trimmed.y, w: p.trimmed.w, h: p.trimmed.h }
        : { x: 0, y: 0, w: def.w, h: def.h },
      sourceSize,
    };
    if (def.pivot) entry.pivot = { x: round6(def.pivot.x), y: round6(def.pivot.y) };
    json.frames[def.key] = entry;
  }
  return { name, image: { w: size, h: size, rgba }, json };
}
