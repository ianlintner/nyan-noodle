// Lighting & atmosphere FX: soft radial masks (erase punch, lantern/stove glow)
// plus strict-palette cat shadow, steam puffs, coins and hearts.
//
// Recorded palette-lint decision (NN-A1.5): the three soft-disc masks are the
// only frames matching `validate.mjs`'s /^fx\/(glow_|light_)/ exemption. Their
// semi-transparent anti-aliased falloff is a continuous alpha ramp, not a
// palette colour choice; these pixels are composited as alpha masks / ADD glows
// and never appear as opaque art. All other fx/* frames are strict PALETTE_V2.
import { CanvasV2, tokenColor } from '../canvas.mjs';

/** Radial alpha falloff: opaque core, smooth quadratic fade to 0 at the rim. */
function softDisc(size, token, core = 0.15, peak = 255) {
  const c = new CanvasV2(size, size);
  const [r, g, b] = tokenColor(token);
  const mid = (size - 1) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - mid, y - mid) / (size / 2);
      const t = d <= core ? 1 : Math.max(0, 1 - (d - core) / (1 - core));
      c.setRgba(x, y, r, g, b, Math.round(peak * t * t));
    }
  return c.toImage();
}

function shadowCat() {
  const c = new CanvasV2(28, 10);
  c.ellipse(13.5, 4.5, 13, 4, 'nightDeep');
  c.ellipse(13.5, 4.5, 9, 2, 'ink');
  return c.toImage();
}

function steam(i) {
  const c = new CanvasV2(16, 16);
  const blobs = [
    [
      [8, 9, 3, 3],
      [6, 5, 2, 2],
      [10, 3, 1, 1],
    ],
    [
      [7, 9, 4, 3],
      [9, 5, 2, 2],
      [6, 2, 1, 1],
    ],
    [
      [8, 10, 3, 2],
      [7, 6, 3, 2],
      [9, 2, 2, 2],
    ],
  ][i];
  for (const [cx, cy, rx, ry] of blobs) c.ellipse(cx, cy, rx, ry, 'pebbleLight');
  for (const [cx, cy, rx, ry] of blobs)
    c.ellipse(cx - 0.5, cy - 0.5, Math.max(0, rx - 1), Math.max(0, ry - 1), 'steamWhite');
  return c.toImage();
}

function coin(i) {
  const c = new CanvasV2(16, 16);
  // Spin: full face -> narrowing -> edge-on -> narrowing (other side).
  const halfW = [6, 4, 1, 4][i];
  c.ellipse(7.5, 7.5, halfW, 6, 'woodDark');
  c.ellipse(7.5, 7.5, Math.max(0, halfW - 1), 5, 'brothGold');
  if (halfW > 2) {
    c.ellipse(7, 7, Math.max(0, halfW - 3), 3, 'lanternYellow');
    c.set(5 + (i === 1 ? 1 : 0), 4, 'glowPale');
  }
  return c.toImage();
}

function heart(i) {
  const c = new CanvasV2(16, 16);
  const rows =
    i === 0
      ? [
          '................',
          '..XXX......XXX..',
          '.XRRRX....XRRRX.',
          'XRPRRRXXXXRRRRRX',
          'XRPRRRRRRRRRRRRX',
          'XRRRRRRRRRRRRRRX',
          '.XRRRRRRRRRRRRX.',
          '..XRRRRRRRRRRX..',
          '...XRRRRRRRRX...',
          '....XRRRRRRX....',
          '.....XRRRRX.....',
          '......XRRX......',
          '.......XX.......',
          '................',
          '................',
          '................',
        ]
      : [
          '................',
          '................',
          '...XX......XX...',
          '..XRRX....XRRX..',
          '.XRPRRXXXXRRRRX.',
          '.XRPRRRRRRRRRRX.',
          '.XRRRRRRRRRRRRX.',
          '..XRRRRRRRRRRX..',
          '...XRRRRRRRRX...',
          '....XRRRRRRX....',
          '.....XRRRRX.....',
          '......XRRX......',
          '.......XX.......',
          '................',
          '................',
          '................',
        ];
  c.bitmap(0, 0, rows, { X: 'plumRose', R: 'rosewood', P: 'blossomPale' });
  return c.toImage();
}

export function lightingFxFrames() {
  return [
    { key: 'fx/light_punch_96', image: softDisc(96, 'steamWhite', 0.35) },
    { key: 'fx/glow_lantern_96', image: softDisc(96, 'lanternYellow', 0.1) },
    { key: 'fx/glow_stove_64', image: softDisc(64, 'misoOrange', 0.1) },
    { key: 'fx/shadow_cat', image: shadowCat() },
    ...[0, 1, 2].map((i) => ({ key: `fx/steam_${i}`, image: steam(i) })),
    ...[0, 1, 2, 3].map((i) => ({ key: `fx/coin_${i}`, image: coin(i) })),
    ...[0, 1].map((i) => ({ key: `fx/heart_${i}`, image: heart(i) })),
  ];
}
