// Deterministic bake-off stills. Exports buildSpike() -> Map<path, PNG Buffer>.
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { encodePng, decodePng } from '../art/core.mjs';
import { CanvasV2, tokenColor } from './canvas.mjs';
import { tabbyFrames } from './rig/tabby.mjs';
import { bowlFrames } from './pieces/bowl.mjs';
import { cartFrames } from './pieces/cartCorner.mjs';

const PIECES = 'docs/art/spike/pieces';
const STILLS = 'docs/art/spike';
const byKey = (frames) => Object.fromEntries(frames.map(({ key, image }) => [key, image]));

/** Concatenate images of equal height in one row on a transparent ground. */
function row(images, height) {
  const w = images.reduce((n, im) => n + im.w, 0);
  const out = new CanvasV2(w, height);
  let x = 0;
  for (const im of images) {
    out.blit(im, x, Math.floor((height - im.h) / 2));
    x += im.w;
  }
  return out.toImage();
}

/** Alpha-blend a warm radial light pool and a translucent dusk tint into a still. */
function grade(c, pool, tint) {
  const [tr, tg, tb] = tokenColor('amberSky');
  const [nr, ng, nb] = tokenColor('nightDeep');
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      const [r, g, b, a] = c.at(x, y);
      if (a === 0) continue;
      const dx = (x - pool.x) / pool.rx;
      const dy = (y - pool.y) / pool.ry;
      const d = Math.max(0, 1 - (dx * dx + dy * dy));
      const warm = 0.42 * d * d;
      let rr = r * (1 - warm) + tr * warm;
      let gg = g * (1 - warm) + tg * warm;
      let bb = b * (1 - warm) + tb * warm;
      const dusk = tint * (0.35 + 0.4 * (y / c.h));
      rr = rr * (1 - dusk) + nr * dusk;
      gg = gg * (1 - dusk) + ng * dusk;
      bb = bb * (1 - dusk) + nb * dusk;
      c.setRgba(x, y, rr, gg, bb, a);
    }
  return c;
}

/** Paint a dusk alley backdrop so the stills are not mostly empty. */
function backdrop(c, wPx, hPx) {
  for (let y = 0; y < hPx; y++)
    for (let x = 0; x < wPx; x++) {
      const t = y / hPx;
      // Top night sky through indigo to a warm lantern-lit lower wall.
      const a = [0.09 + t * 0.08, 0.11 + t * 0.06, 0.25 - t * 0.05];
      c.setRgba(x, y, 23 + a[0] * 120, 27 + a[1] * 110, 54 + a[2] * 100, 255);
    }
  // A few dim alley windows and hanging noren silhouettes in the upper field.
  const [wr, wg, wb] = tokenColor('duskPeriwinkle');
  for (let y = 18; y < hPx * 0.36; y += 44)
    for (let x = 24; x < wPx; x += 88) {
      c.rect(x, y, 16, 22, 'nightBlue');
      c.setRgba(x + 3, y + 4, wr * 0.5, wg * 0.5, wb * 0.5, 255);
      c.setRgba(x + 10, y + 12, wr * 0.35, wg * 0.35, wb * 0.35, 255);
    }
}

/** Build the cart-corner scene at native texel resolution (before 4x scaling). */
function scene(w, h, cat, bowl) {
  const c = new CanvasV2(w, h);
  const tiles = byKey(cartFrames());
  const floor = tiles['tile/cart_floor_1'];
  const wall = tiles['tile/cart_wall_0'];
  // Wall band across the top; floor band below it.
  const fy = Math.floor(h * 0.42);
  for (let x = 0; x < w; x += 32) c.blit(wall, x, fy - 32);
  for (let x = 0; x < w; x += 32) c.blit(floor, x, fy);
  // Counter ledge in front of the wall.
  c.rect(0, fy - 5, w, 5, 'woodUmber');
  c.rect(0, fy - 5, w, 1, 'woodLight');
  c.rect(0, fy - 1, w, 1, 'woodDark');
  // Lantern bracket near the right.
  c.blit(tiles['prop/lantern_bracket'], w - 60, fy - 74);
  // Table bowl on the counter (24x20 world frame).
  const bx = Math.floor(w * 0.62);
  c.blit(bowl, bx, fy - 25);
  // Steam wisps above the bowl, kept inside the palette.
  c.rect(bx + 5, fy - 29, 2, 3, 'steamWhite');
  c.rect(bx + 12, fy - 31, 2, 4, 'pebbleLight');
  c.rect(bx + 18, fy - 28, 2, 3, 'steamWhite');
  // Shadow, stool and seated cat close to the counter so the pose reads as dining.
  const cx = Math.floor(w * 0.28);
  const cy = fy + 2;
  c.rect(cx + 2, cy + 37, 16, 3, 'woodDark');
  c.rect(cx + 4, cy + 40, 3, 8, 'woodUmber');
  c.rect(cx + 13, cy + 40, 3, 8, 'woodUmber');
  c.blit(tiles['fx/shadow_small'], cx + 4, cy + 35);
  c.blit(cat, cx, cy - 10);
  return c;
}

function still(wPx, hPx, cat, bowl) {
  const w = Math.ceil(wPx / 4);
  const h = Math.ceil(hPx / 4);
  const device = new CanvasV2(wPx, hPx);
  backdrop(device, wPx, hPx);
  const native = scene(w, h, cat, bowl).scale(4);
  device.blit(native, 0, 0);
  grade(
    device,
    { x: Math.floor(wPx * 0.62), y: Math.floor(hPx * 0.45), rx: wPx * 0.46, ry: hPx * 0.42 },
    0.22,
  );
  return encodePng(device.w, device.h, device.rgba);
}

/** @returns {Map<string,Buffer>} every output path mapped to its PNG bytes. */
export function buildSpike() {
  const out = new Map();
  const cats = tabbyFrames();
  const bowls = bowlFrames();
  const cart = cartFrames();
  const byCat = byKey(cats);
  const byBowl = byKey(bowls);

  out.set(
    `${PIECES}/cat-tabby.png`,
    encodePng(
      512,
      48,
      row(
        cats.map((f) => f.image),
        48,
      ).rgba,
    ),
  );
  out.set(
    `${PIECES}/cart-corner.png`,
    encodePng(
      240,
      48,
      row(
        cart.map((f) => f.image),
        48,
      ).rgba,
    ),
  );
  out.set(
    `${PIECES}/bowl-tonkotsu-64.png`,
    encodePng(64, 64, byBowl['food/bowl_tonkotsu_counter'].rgba),
  );
  out.set(
    `${PIECES}/bowl-tonkotsu-24.png`,
    encodePng(24, 20, byBowl['food/bowl_tonkotsu_table'].rgba),
  );

  const seated = byCat['cat/tabby/slurp_0'];
  const tableBowl = byBowl['food/bowl_tonkotsu_table'];
  out.set(`${STILLS}/spike-cart-390.png`, still(1170, 2532, seated, tableBowl));
  out.set(`${STILLS}/spike-cart-1920.png`, still(1920, 1080, seated, tableBowl));

  // Optional hybrid path: only when a hand-cleaned 64x64 master still is present.
  const hybrid = 'art-src/stills/bowl-tonkotsu-64.png';
  if (existsSync(hybrid)) {
    const masterBowl = decodePng(readFileSync(hybrid));
    out.set(`${STILLS}/spike-cart-390-hybrid.png`, still(1170, 2532, seated, masterBowl));
    out.set(`${STILLS}/spike-cart-1920-hybrid.png`, still(1920, 1080, seated, masterBowl));
  }
  return out;
}

if (process.argv[1]?.endsWith('spike.mjs')) {
  const outputs = buildSpike();
  for (const [path, buf] of outputs) {
    mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
    writeFileSync(path, buf);
  }
  console.info(`wrote ${outputs.size} files`);
}
