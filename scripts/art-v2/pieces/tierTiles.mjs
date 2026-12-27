// NN-A2.1 tier architecture: 40 bespoke 32x32 tiles across four shop tiers.
// Floors are authored on a 40x40 torus and cropped to a 32x32 window, so the
// four variants of a venue are four windows of one continuous periodic field:
// no border stripe, no joint at the tile edge, any two variants abut seamlessly.
import { CanvasV2 } from '../canvas.mjs';
import { TIER_IDS } from '../manifestA2.mjs';

export const TIERS = TIER_IDS;

// Deterministic hash noise, no Math.random: texture must be byte-identical.
// Coordinates wrap on the 40px floor torus (T) so every field is periodic.
const T = 40;
const wrap = (v) => ((v % T) + T) % T;
function noise(x, y, seed) {
  let n = (wrap(x) * 374761393 + wrap(y) * 668265263 + seed * 2246822519) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Material plates: [base, grainA, grainB, seam, seamHi, slate, slateHi].
const FLOOR = {
  stall: ['woodLight', 'woodMid', 'caramelFur', 'woodDark', 'shoyuDark', 'slate', 'stone'],
  small_shop: [
    'woodMid',
    'caramelFur',
    'woodLight',
    'shoyuDark',
    'woodDark',
    'warmIvory',
    'parchment',
  ],
  ramen_bar: ['woodDark', 'woodUmber', 'shoyuDark', 'ink', 'charcoalFur', 'slate', 'shadowSlate'],
  grand_hall: ['tatami', 'parchment', 'warmIvory', 'woodDark', 'woodMid', 'slate', 'shadowSlate'],
};

/** A broken seam run: dashed 1px shadow + 1px highlight, never a full line. */
function seamRun(c, p, x, y, len, horizontal) {
  for (let k = 0; k < len; k++) {
    if (noise(x + k, y + k, 11) < 0.18) continue;
    const xx = horizontal ? x + k : x;
    const yy = horizontal ? y : y + k;
    c.set(xx, yy, p[3]);
    if (horizontal) c.set(xx, wrap(yy + 1), p[4]);
    else c.set(wrap(xx + 1), yy, p[4]);
  }
}

/** Wood plate: wrapped grain fibres, broken board seams and butt joints. */
function plankField(c, p, seed) {
  c.rect(0, 0, T, T, p[0]);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const n = noise(x, y, seed);
      if (n > 0.88) c.set(x, y, p[1]);
      else if (n < 0.1) c.set(x, y, p[2]);
    }
  for (let i = 0; i < 9; i++)
    seamRun(
      c,
      p,
      Math.floor(noise(i, 3, seed + 5) * 5) * 8,
      Math.floor(noise(i, 4, seed + 7) * 40),
      8 + Math.floor(noise(i, 5, seed + 9) * 14),
      false,
    );
  for (let i = 0; i < 6; i++)
    seamRun(
      c,
      p,
      Math.floor(noise(i, 7, seed + 19) * 40),
      Math.floor(noise(i, 6, seed + 17) * 5) * 8,
      8 + Math.floor(noise(i, 8, seed + 21) * 14),
      true,
    );
  for (let i = 0; i < 12; i++) {
    const bx = Math.floor(noise(i, 1, seed + 31) * 5) * 8 + 3;
    const by = Math.floor(noise(i, 2, seed + 37) * 40);
    if (noise(bx, by, seed + 41) > 0.5) c.rect(bx, by, 3, 1, p[3]);
  }
}

/** Woven tatami plate: interlaced rush weave plus broken cedar heri dashes. */
function tatamiField(c, p, seed) {
  c.rect(0, 0, T, T, p[0]);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const strip = Math.floor((y + (noise(Math.floor(x / 16), 0, seed) > 0.5 ? 1 : 0)) / 4);
      if ((x + strip) % 2 === 0) {
        if (noise(x, y, seed) > 0.35) c.set(x, y, p[1]);
      } else if (noise(x, y, seed + 3) < 0.3) c.set(x, y, p[2]);
    }
  for (let i = 0; i < 8; i++)
    c.rect(
      Math.floor(noise(i, 11, seed + 5) * 5) * 8,
      Math.floor(noise(i, 12, seed + 7) * 40),
      1,
      6 + Math.floor(noise(i, 13, seed + 9) * 10),
      p[3],
    );
  for (let i = 0; i < 6; i++)
    c.rect(
      Math.floor(noise(i, 15, seed + 19) * 40),
      Math.floor(noise(i, 14, seed + 17) * 5) * 8,
      6 + Math.floor(noise(i, 16, seed + 21) * 10),
      1,
      p[3],
    );
}

/** Running-bond slate kitchen plate: 16x8 tiles with 1px grout, wrapped. */
function slateField(c, p) {
  c.rect(0, 0, T, T, p[5]);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const n = noise(x, y, 53);
      if (n > 0.7) c.set(x, y, p[6]);
      else if (n < 0.2) c.set(x, y, p[2]);
    }
  for (let y = 0; y < T; y += 8) {
    const off = (y / 8) % 2 === 0 ? 0 : 8;
    for (let x = 0; x < T; x++) c.set(x, y, p[3]);
    for (let x = off; x < T; x += 16) for (let k = 1; k < 8; k++) c.set(x, y + k, p[3]);
  }
}

/** Cut a slate kitchen island into the plate at [rx,ry,rw,rh] on the torus. */
function slateIsland(c, p, [rx, ry, rw, rh]) {
  const slate = new CanvasV2(T, T);
  slateField(slate, p);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const dx = (x - rx + T) % T;
      const dy = (y - ry + T) % T;
      const i = (y * T + x) * 4;
      if (dx < rw && dy < rh) c.rgba.set(slate.rgba.subarray(i, i + 4), i);
      else if ((dx === rw && dy < rh) || (dy === rh && dx < rw)) c.set(x, y, p[3]);
    }
}

/** Variant motif on the shared torus, tucked inside the 32x32 window. */
function floorMotif(c, tier, variant, p, seed) {
  if (tier === 'stall') {
    if (variant === 1)
      for (const [kx, ky] of [
        [9, 13],
        [23, 21],
      ]) {
        c.rect(kx - 2, ky, 5, 1, p[4]);
        c.rect(kx - 1, ky - 1, 3, 3, p[4]);
        c.rect(kx, ky, 1, 1, p[3]);
      }
    else if (variant === 2)
      for (const [x, y, w] of [
        [5, 22, 5],
        [18, 9, 7],
        [26, 25, 3],
      ]) {
        c.rect(x, y, w, 2, p[5]);
        c.rect(x + 1, y + 2, w - 2, 1, p[5]);
      }
    else if (variant === 3)
      for (const y of [6, 7, 17, 18, 26])
        for (let x = 4; x < 28; x += 2) if (noise(x, y, seed + 31) > 0.25) c.set(x, y, p[3]);
  } else if (tier === 'small_shop') {
    if (variant === 1)
      for (const [x, y] of [
        [7, 11],
        [21, 23],
      ]) {
        c.rect(x, y, 4, 1, p[4]);
        c.rect(x + 1, y - 1, 2, 3, p[4]);
      }
    else if (variant === 2) {
      c.rect(4, 20, 8, 2, p[6]);
      c.rect(17, 7, 9, 2, p[6]);
    } else if (variant === 3)
      for (const y of [5, 14, 24, 27])
        for (let x = 3; x < 29; x += 3) if (noise(x, y, seed + 12) > 0.3) c.set(x, y, p[4]);
  } else if (tier === 'ramen_bar') {
    if (variant === 1) {
      c.rect(6, 8, 12, 7, p[5]);
      c.rect(7, 9, 10, 5, p[6]);
      c.rect(8, 10, 3, 1, p[2]);
    } else if (variant === 2)
      for (const [x, y, w] of [
        [5, 21, 8],
        [19, 6, 7],
      ]) {
        c.rect(x, y, w, 2, p[5]);
        c.rect(x + 1, y + 2, w - 2, 1, p[6]);
      }
    else if (variant === 3) {
      c.rect(3, 13, 26, 1, p[4]);
      c.rect(3, 14, 26, 1, p[5]);
      for (let x = 5; x < 28; x += 4) c.rect(x, 24, 2, 1, p[4]);
    }
  } else {
    // Flagship: tatami islands, a cedar border and a slate kitchen slab.
    if (variant === 1) for (let x = 7; x < 24; x += 3) c.rect(x, 7, 1, 8, p[2]);
    if (variant === 3) for (let x = 8; x < 25; x += 3) c.rect(x, 8, 1, 15, p[2]);
    slateIsland(
      c,
      p,
      [
        [10, 18, 12, 8],
        [7, 19, 18, 7],
        [16, 18, 11, 6],
        [10, 8, 14, 10],
      ][variant],
    );
  }
}

function floor(tier, variant) {
  const p = FLOOR[tier];
  const seed = variant * 7 + TIERS.indexOf(tier) * 10 + 1;
  const field = new CanvasV2(T, T);
  if (tier === 'grand_hall') tatamiField(field, p, seed);
  else plankField(field, p, seed);
  floorMotif(field, tier, variant, p, seed);
  // Crop the variant's 32x32 window from the shared periodic field: offsets
  // (0,0), (8,0), (0,8), (8,8) so a 2x2 patch never repeats a window.
  const ox = (variant % 2) * 8;
  const oy = Math.floor(variant / 2) * 8;
  const out = new CanvasV2(32, 32);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const s = ((oy + y) * T + ox + x) * 4;
      out.rgba.set(field.rgba.subarray(s, s + 4), (y * 32 + x) * 4);
    }
  return out.toImage();
}

function wall(tier, variant) {
  const c = new CanvasV2(32, 32);
  if (tier === 'stall') {
    c.rect(0, 0, 32, 32, 'woodMid');
    for (let x = 0; x < 32; x += 7) {
      c.rect(x, 0, 5, 30, variant ? 'woodLight' : 'caramelFur');
      c.rect(x + 5, 0, 1, 30, 'woodDark');
    }
    // Bamboo lashing crosses the slats mid-height.
    c.rect(0, 15, 32, 2, 'bambooMid');
    c.rect(0, 16, 32, 1, 'sproutLight');
    for (const x of [4, 18, 30]) c.rect(x, 13, 2, 6, 'shoyuDark');
    c.rect(0, 30, 32, 2, 'woodUmber');
  } else if (tier === 'small_shop') {
    c.rect(0, 0, 32, 32, variant ? 'cream' : 'paperPink');
    c.rect(0, 0, 32, 3, 'woodDark');
    c.rect(0, 29, 32, 3, 'woodMid');
    // Glowing shoji window: warm pane inside a timber lattice.
    c.rect(5, 6, 22, 20, 'woodDark');
    c.rect(6, 7, 20, 18, 'glowPale');
    for (let x = 6; x < 26; x += 5) c.rect(x, 7, 1, 18, 'woodMid');
    for (let y = 7; y < 25; y += 6) c.rect(6, y, 20, 1, 'woodMid');
    if (variant) c.rect(9, 12, 5, 3, 'lanternYellow');
  } else if (tier === 'ramen_bar') {
    c.rect(0, 0, 32, 32, 'woodUmber');
    c.rect(0, 0, 32, 12, 'nightDeep');
    // Ranma transom: evenly spaced timber grille over indigo.
    for (let x = 2; x < 32; x += 5) c.rect(x, 2, 2, 9, 'woodDark');
    c.rect(0, 11, 32, 2, 'woodMid');
    // Indigo wainscot below.
    c.rect(0, 14, 32, 15, 'norenIndigo');
    c.rect(0, 14, 32, 1, 'duskPeriwinkle');
    for (let x = 0; x < 32; x += 8) c.rect(x, 15, 1, 14, 'shadowSlate');
    if (variant) c.rect(22, 20, 5, 5, 'crimsonDeep');
    c.rect(0, 29, 32, 3, 'shoyuDark');
  } else {
    c.rect(0, 0, 32, 32, 'woodUmber');
    c.rect(0, 0, 32, 3, 'woodDark');
    // Lacquered pillars bracket a broad glowing shoji screen.
    c.rect(2, 3, 4, 26, 'crimsonDeep');
    c.rect(3, 4, 1, 24, 'misoOrange');
    c.rect(26, 3, 4, 26, 'crimsonDeep');
    c.rect(27, 4, 1, 24, 'misoOrange');
    c.rect(7, 5, 18, 22, 'woodDark');
    c.rect(8, 6, 16, 20, variant ? 'glowPale' : 'parchment');
    for (let x = 8; x < 24; x += 4) c.rect(x, 6, 1, 20, 'woodMid');
    for (let y = 6; y < 26; y += 5) c.rect(8, y, 16, 1, 'woodMid');
    c.rect(14, 13, 4, 4, 'brothGold');
    c.rect(0, 29, 32, 3, 'shoyuDark');
  }
  return c.toImage();
}

function eave(tier, variant) {
  const c = new CanvasV2(32, 32);
  if (tier === 'stall') {
    // Corrugated tin: alternating light/dark folds, bamboo tie trim below.
    c.rect(0, 0, 32, 32, 'stone');
    for (let x = 0; x < 32; x += 4) {
      c.rect(x, 0, 2, 24, 'pebbleLight');
      c.rect(x + 2, 0, 2, 24, 'slate');
    }
    c.rect(0, 24, 32, 3, 'bambooMid');
    c.rect(0, 25, 32, 1, 'sproutLight');
    for (const x of [5, 21]) c.rect(x, 22, 3, 8, 'shoyuDark');
    c.rect(0, 28, 32, 4, 'woodDark');
    if (variant) c.rect(13, 7, 6, 4, 'mossDeep');
  } else if (tier === 'small_shop') {
    // Kawara: curved overlapping clay roof tiles.
    c.rect(0, 0, 32, 32, 'shoyuDark');
    for (let x = -2; x < 32; x += 8) {
      c.rect(x + 1, 0, 6, 28, variant ? 'chashuCrust' : 'misoOrange');
      c.rect(x + 2, 0, 4, 27, 'chiliRed');
      c.rect(x + 3, 0, 2, 26, 'misoOrange');
      c.rect(x + 1, 26, 6, 2, 'woodUmber');
    }
    c.rect(0, 28, 32, 4, 'woodDark');
    c.rect(0, 30, 32, 1, 'woodMid');
  } else if (tier === 'ramen_bar') {
    // Dark rafters with an overhead lantern beam.
    c.rect(0, 0, 32, 32, 'nightDeep');
    for (let x = 1; x < 32; x += 7) c.rect(x, 0, 3, 28, 'woodDark');
    c.rect(0, 18, 32, 4, 'woodUmber');
    c.rect(0, 19, 32, 1, 'woodMid');
    c.rect(5, 22, 6, 8, 'crimsonDeep');
    c.rect(6, 23, 4, 6, 'glowPale');
    c.rect(21, 22, 6, 8, variant ? 'crimsonDeep' : 'woodLight');
    c.rect(22, 23, 4, 6, 'lanternYellow');
    c.rect(0, 30, 32, 2, 'ink');
  } else {
    // Flagship double kawara with a gold crest cap.
    c.rect(0, 0, 32, 32, 'shoyuDark');
    for (let x = -2; x < 32; x += 6) {
      c.rect(x + 1, 0, 5, 30, 'woodUmber');
      c.rect(x + 2, 0, 3, 29, variant ? 'crimsonDeep' : 'chiliRed');
      c.rect(x + 3, 0, 1, 28, 'woodLight');
    }
    c.rect(0, 0, 32, 4, 'brothGold');
    c.rect(0, 2, 32, 2, 'lanternYellow');
    c.rect(13, 4, 6, 6, 'brothGold');
    c.rect(15, 5, 2, 4, 'woodDark');
    c.rect(0, 30, 32, 2, 'woodDark');
  }
  return c.toImage();
}

function threshold(tier, variant) {
  const c = new CanvasV2(32, 32);
  if (tier === 'stall') {
    c.rect(0, 0, 32, 18, 'stone');
    c.rect(0, 18, 32, 14, variant ? 'slate' : 'stone');
    for (let x = 0; x < 32; x += 8) c.rect(x, 0, 1, 18, 'shadowSlate');
    c.rect(3, 19, 5, 2, 'lavenderSleep');
    c.rect(19, 24, 7, 2, 'pebbleLight');
    c.rect(0, 17, 32, 1, 'pebbleLight');
  } else if (tier === 'small_shop') {
    c.rect(0, 0, 32, 32, 'warmIvory');
    c.rect(0, 7, 32, 3, 'stone');
    c.rect(0, 10, 32, 2, 'slate');
    // Genkan stepping stone and timber sill.
    c.rect(5, 14, 22, 14, 'pebbleLight');
    c.rect(6, 15, 20, 12, 'stone');
    c.rect(6, 15, 20, 1, 'catWhite');
    c.rect(0, 4, 32, 3, variant ? 'woodMid' : 'woodDark');
    c.rect(0, 29, 32, 3, 'woodUmber');
  } else if (tier === 'ramen_bar') {
    c.rect(0, 0, 32, 32, 'shadowSlate');
    c.rect(0, 0, 32, 12, 'slate');
    c.rect(0, 12, 32, 2, 'nightDeep');
    c.rect(3, 14, 26, 16, 'nightDeep');
    c.rect(5, 16, 22, 12, 'woodUmber');
    c.rect(6, 17, 20, 10, variant ? 'shoyuDark' : 'charcoalFur');
    c.rect(0, 30, 32, 2, 'ink');
    c.rect(12, 20, 8, 1, 'woodMid');
  } else {
    c.rect(0, 0, 32, 32, 'stone');
    c.rect(0, 4, 32, 3, 'pebbleLight');
    c.rect(0, 7, 32, 2, 'shadowSlate');
    // Carved stone step with a koi alcove glint.
    c.rect(3, 11, 26, 18, 'slate');
    c.rect(4, 12, 24, 16, 'stone');
    c.rect(4, 12, 24, 1, 'catWhite');
    c.rect(9, 18, 14, 7, 'tealTile');
    c.rect(11, 20, 4, 2, 'seafoamGlaze');
    c.rect(18, 21, 3, 2, variant ? 'brothGold' : 'seafoamGlaze');
    c.rect(0, 29, 32, 3, 'shadowSlate');
  }
  return c.toImage();
}

/** All 40 A2.1 architecture tiles, in the manifest's exact order. */
export function tierTileFrames() {
  const out = [];
  for (const tier of TIERS)
    for (const [part, maker, count] of [
      ['floor', floor, 4],
      ['wall', wall, 2],
      ['eave', eave, 2],
      ['threshold', threshold, 2],
    ])
      for (let i = 0; i < count; i++)
        out.push({ key: `tile/${tier}_${part}_${i}`, image: maker(tier, i) });
  return out;
}
