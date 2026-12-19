// Four seamless 256x128 parallax strips for the yokocho alley.
// Every row uses periodic (modulo-wrapped) shapes so x=0 joins x=255 exactly.
import { CanvasV2 } from '../canvas.mjs';

const W = 256;
const H = 128;
const wrapRect = (c, x, y, w, h, token) => {
  for (let i = 0; i < w; i++) c.set((x + i) % W, y, token);
  if (h > 1) wrapRect(c, x, y + 1, w, h - 1, token);
};
/** Shortest signed horizontal distance on a 256px periodic axis. */
const wrapDX = (x, cx) => ((((x - cx + W / 2) % W) + W) % W) - W / 2;
const wrapEllipse = (c, cx, cy, rx, ry, token) => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    if (y < 0 || y >= H) continue;
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = wrapDX(x, cx) / (rx + 0.5);
      const dy = (y - cy) / (ry + 0.5);
      if (dx * dx + dy * dy <= 1) c.set(((x % W) + W) % W, y, token);
    }
  }
};

// Exported for regression tests of the periodic shape helpers.
export const __testShapes = { wrapDX, wrapEllipse, wrapRect };

/** Force an exact horizontal seam: the last column repeats the first. */
function sealSeam(c) {
  for (let y = 0; y < H; y++) {
    const i = y * W * 4;
    c.rgba.set(c.rgba.subarray(i, i + 4), (y * W + W - 1) * 4);
  }
  return c;
}

// L0: graded dusk sky with a crescent moon and sparse stars (period 256).
function sky() {
  const c = new CanvasV2(W, H);
  c.rect(0, 0, W, H, 'nightDeep');
  const bands = [
    [0, 16, 'nightDeep'],
    [16, 16, 'nightBlue'],
    [32, 20, 'norenIndigo'],
    [52, 18, 'duskPeriwinkle'],
    [70, 20, 'plumRose'],
    [90, 38, 'amberSky'],
  ];
  for (const [y, h, token] of bands) c.rect(0, y, W, h, token);
  wrapEllipse(c, 198, 28, 7, 7, 'glowPale');
  wrapEllipse(c, 201, 26, 6, 6, 'nightDeep'); // crescent bite
  for (const [x, y] of [
    [12, 11],
    [48, 20],
    [96, 8],
    [130, 24],
    [167, 13],
    [232, 34],
  ]) {
    c.set(x, y, 'steamWhite');
    c.set((x + 1) % W, y, 'pebbleLight');
  }
  // Periodic horizon transition band; a uniform row keeps the seam seamless.
  c.rect(0, 124, W, 2, 'nightBlue');
  return sealSeam(c).toImage();
}

// L1: distant roofline silhouettes, lit windows, poles with catenary wires.
function roofs() {
  const c = new CanvasV2(W, H);
  wrapEllipse(c, 70, 34, 12, 9, 'mossDeep'); // pine canopy
  wrapEllipse(c, 224, 30, 14, 10, 'mossDeep');
  for (const base of [0, 64, 128, 192]) {
    // Two staggered tiled roofs per 64px repeat.
    wrapRect(c, base, 66, 30, 5, 'nightBlue');
    wrapRect(c, base + 3, 60, 24, 6, 'shadowSlate');
    wrapRect(c, base + 6, 57, 18, 3, 'slate');
    wrapRect(c, base + 38, 78, 26, 5, 'nightBlue');
    wrapRect(c, base + 41, 72, 20, 6, 'shadowSlate');
    wrapRect(c, base + 44, 69, 14, 3, 'slate');
    wrapRect(c, base + 2, 71, 27, 38, 'nightDeep');
    wrapRect(c, base + 40, 83, 23, 26, 'nightDeep');
    // Lit upstairs windows.
    wrapRect(c, base + 8, 80, 5, 6, 'lanternYellow');
    wrapRect(c, base + 21, 80, 4, 6, 'brothGold');
    wrapRect(c, base + 45, 92, 5, 6, 'lanternYellow');
  }
  wrapRect(c, 152, 36, 3, 92, 'woodUmber'); // power pole
  for (let x = 0; x < W; x++) {
    const sag = Math.round(6 * Math.sin((Math.PI * ((x + 32) % 128)) / 128));
    c.set(x, 56 + sag, 'ink');
    c.set(x, 62 + sag, 'shadowSlate');
  }
  return sealSeam(c).toImage();
}

// L2: midground neighbour stalls with eave-mounted lanterns and crates.
function stalls() {
  const c = new CanvasV2(W, H);
  for (const base of [0, 128]) {
    wrapRect(c, base, 26, 56, 4, 'woodDark'); // eave beam
    wrapRect(c, base + 2, 22, 52, 4, 'woodMid');
    wrapRect(c, base + 4, 20, 48, 2, 'woodLight');
    wrapRect(c, base + 2, 30, 52, 20, 'norenIndigo'); // shuttered front
    for (let x = base + 4; x < base + 54; x += 6) wrapRect(c, x, 31, 1, 18, 'nightBlue');
    wrapRect(c, base + 2, 50, 52, 3, 'woodUmber');
    wrapRect(c, base + 4, 53, 48, 30, 'shadowSlate');
    // Eave-mounted lantern: bracket reaches UP to the eave.
    wrapRect(c, base + 9, 16, 2, 6, 'woodDark');
    wrapEllipse(c, base + 10, 27, 5, 7, 'crimsonDeep');
    wrapRect(c, base + 8, 22, 5, 10, 'lanternYellow');
    wrapRect(c, base + 9, 24, 3, 6, 'glowPale');
    wrapRect(c, base + 43, 16, 2, 6, 'woodDark');
    wrapEllipse(c, base + 44, 27, 4, 6, 'crimsonDeep');
    wrapRect(c, base + 42, 23, 4, 8, 'brothGold');
    // Crates and a potted fern, all sitting on the stall plinth.
    wrapRect(c, base + 16, 76, 12, 9, 'woodMid');
    wrapRect(c, base + 16, 76, 12, 1, 'woodLight');
    wrapRect(c, base + 30, 79, 10, 6, 'woodDark');
    wrapRect(c, base + 62, 38, 26, 3, 'woodDark'); // second stall, offset
    wrapRect(c, base + 64, 41, 22, 32, 'norenIndigo');
    wrapRect(c, base + 64, 41, 22, 1, 'duskPeriwinkle');
    wrapRect(c, base + 62, 73, 26, 3, 'woodUmber');
    wrapRect(c, base + 70, 66, 10, 7, 'tealTile'); // pot on the ground
    wrapEllipse(c, base + 75, 63, 7, 5, 'mossDeep');
    wrapEllipse(c, base + 72, 61, 4, 3, 'bambooMid');
  }
  return sealSeam(c).toImage();
}

// L3: foreground wet cobblestone with a raised curb and puddle sheen.
function street() {
  const c = new CanvasV2(W, H);
  c.rect(0, 0, W, H, 'shadowSlate');
  c.rect(0, 0, W, 10, 'slate'); // curb cap
  c.rect(0, 0, W, 2, 'pebbleLight');
  c.rect(0, 10, W, 2, 'ink');
  for (let row = 0; row < 9; row++) {
    const y = 12 + row * 13;
    const offset = row % 2 ? 8 : 0;
    c.rect(0, y, W, 1, 'nightBlue');
    for (let x = offset; x < W + 16; x += 16) {
      const px = x % W;
      wrapRect(c, px, y + 1, 15, 11, row % 3 === 0 ? 'stone' : 'slate');
      wrapRect(c, px, y + 1, 14, 1, 'catGrey');
      wrapRect(c, px, y + 11, 15, 1, 'shadowSlate');
      wrapRect(c, px + 1, y + 3, 3, 1, 'pebbleLight');
    }
  }
  for (const [x, y] of [
    [24, 44],
    [120, 83],
    [214, 34],
  ]) {
    wrapEllipse(c, x, y, 11, 4, 'lavenderSleep');
    wrapRect(c, x - 3, y - 1, 6, 1, 'seafoamGlaze');
  }
  wrapRect(c, 68, 24, 16, 3, 'ink'); // rain grate
  for (let x = 70; x < 84; x += 3) wrapRect(c, x, 25, 1, 2, 'shadowSlate');
  return sealSeam(c).toImage();
}

export function alleyBackdropFrames() {
  return [
    { key: 'backdrop/alley_0', image: sky() },
    { key: 'backdrop/alley_1', image: roofs() },
    { key: 'backdrop/alley_2', image: stalls() },
    { key: 'backdrop/alley_3', image: street() },
  ];
}
