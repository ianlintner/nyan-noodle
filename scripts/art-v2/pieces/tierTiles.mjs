// NN-A2.1 tier architecture: 40 bespoke 32x32 tiles across four shop tiers.
// Every tile is a fully opaque plate; the four floor variants of each venue
// share identical edge bands (x=0..1 / x=30..31, y=0..1 / y=30..31) so any
// variant can be laid beside any other without a visible seam.
import { CanvasV2 } from '../canvas.mjs';
import { TIER_IDS } from '../manifestA2.mjs';

export const TIERS = TIER_IDS;

// Deterministic hash noise, no Math.random: texture must be byte-identical.
function noise(x, y, seed) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function planks(c, seed, palette) {
  c.rect(0, 0, 32, 32, palette[0]);
  // Fine grain fibres across the whole plate. They never form a full-width
  // band, so a tiled floor reads as one continuous surface.
  for (let y = 2; y < 30; y++)
    for (let x = 2; x < 30; x++) {
      const n = noise(Math.floor(x / 4), y, seed);
      if (n > 0.86) c.set(x, y, palette[1]);
      else if (n < 0.08) c.set(x, y, palette[2]);
    }
  // Short staggered butt joints, strictly inside the safe interior (x=4..27,
  // y=5..26) so no tile boundary ever doubles a joint.
  for (let b = 0; b < 4; b++) {
    const x0 = b * 8 + 4;
    const y = 6 + ((b * 5 + seed * 3) % 18);
    c.rect(x0, y, 3, 1, palette[3]);
    c.rect(x0, y + 1, 3, 1, palette[4]);
  }
}

/** A variant's signature motif, confined to the shared safe interior. */
function floorMotif(c, tier, variant, p) {
  if (tier === 'stall') {
    if (variant === 1) {
      // Wood knots: concentric rings of walnut inside a pine board.
      for (const [kx, ky] of [
        [9, 13],
        [23, 21],
      ]) {
        c.rect(kx - 2, ky, 5, 1, p[4]);
        c.rect(kx - 1, ky - 1, 3, 3, p[4]);
        c.rect(kx, ky, 1, 1, p[3]);
      }
    } else if (variant === 2) {
      // Damp wear: cool slate blotches, offset from the seams.
      for (const [x, y, w] of [
        [5, 22, 5],
        [18, 9, 7],
        [26, 25, 3],
      ]) {
        c.rect(x, y, w, 2, p[5]);
        c.rect(x + 1, y + 2, w - 2, 1, p[5]);
      }
    } else if (variant === 3) {
      // Grain edge: long fine dark fibres.
      for (const y of [6, 7, 17, 18, 26])
        for (let x = 4; x < 28; x += 2) if (noise(x, y, 31) > 0.25) c.set(x, y, p[4]);
    }
  } else if (tier === 'small_shop') {
    if (variant === 1) {
      for (const [x, y] of [
        [7, 11],
        [21, 23],
      ]) {
        c.rect(x, y, 4, 1, p[4]);
        c.rect(x + 1, y - 1, 2, 3, p[4]);
      }
    } else if (variant === 2) {
      c.rect(4, 20, 8, 2, p[5]);
      c.rect(17, 7, 9, 2, p[5]);
    } else if (variant === 3) {
      for (const y of [5, 14, 24, 27])
        for (let x = 3; x < 29; x += 3) if (noise(x, y, 12) > 0.3) c.set(x, y, p[4]);
    }
  } else if (tier === 'ramen_bar') {
    if (variant === 1) {
      // Kitchen slate inlay: a cool rectangular service slab.
      c.rect(6, 8, 12, 7, p[5]);
      c.rect(7, 9, 10, 5, p[6]);
      c.rect(8, 10, 3, 1, p[2]);
    } else if (variant === 2) {
      for (const [x, y, w] of [
        [5, 21, 8],
        [19, 6, 7],
      ]) {
        c.rect(x, y, w, 2, p[5]);
        c.rect(x + 1, y + 2, w - 2, 1, p[6]);
      }
    } else if (variant === 3) {
      c.rect(3, 13, 26, 1, p[4]);
      c.rect(3, 14, 26, 1, p[5]);
      for (let x = 5; x < 28; x += 4) c.rect(x, 24, 2, 1, p[4]);
    }
  } else {
    // Flagship floor: woven tatami dining islands, a cedar border and a
    // cool slate kitchen slab. Every variant carries all three materials,
    // but their arrangement differs so the four tiles stay distinct.
    if (variant === 0) {
      c.rect(6, 5, 20, 9, p[4]);
      c.rect(7, 6, 18, 7, p[1]);
      c.rect(10, 18, 12, 8, p[5]);
      c.rect(11, 19, 10, 6, p[6]);
    } else if (variant === 1) {
      c.rect(5, 5, 20, 12, p[4]);
      c.rect(6, 6, 18, 10, p[1]);
      for (let x = 7; x < 24; x += 3) c.rect(x, 7, 1, 8, p[2]);
      c.rect(7, 19, 18, 7, p[5]);
      c.rect(8, 20, 16, 5, p[6]);
    } else if (variant === 2) {
      c.rect(5, 6, 8, 18, p[4]);
      c.rect(6, 7, 6, 16, p[1]);
      c.rect(16, 6, 11, 10, p[5]);
      c.rect(17, 7, 9, 8, p[6]);
      c.rect(16, 18, 11, 6, p[2]);
    } else {
      c.rect(6, 6, 20, 19, p[4]);
      c.rect(7, 7, 18, 17, p[1]);
      for (let x = 8; x < 25; x += 3) c.rect(x, 8, 1, 15, p[2]);
      c.rect(9, 11, 8, 6, p[5]);
      c.rect(10, 12, 6, 4, p[6]);
    }
  }
}

// Shared edge bands for each tier. A joint is painted at x/y = 0, 8, 16 and
// 24 ONLY. The next tile's x=0 joint therefore continues the 8px rhythm
// across the boundary (24 -> 32 = 8px) instead of doubling into a 4px stripe.
// No joint ever touches y=30..31 or x=30..31, so both axes tile cleanly.
function floorEdges(c, f) {
  // Shared border grain on all four sides: two pixels wide, identical for
  // every variant so any two tiles abut without a colour discontinuity.
  for (let y = 0; y < 32; y++) {
    const edgeY = y >= 30 ? y - 30 : y; // wrap so A rows 30/31 == B rows 0/1
    for (const x of [2, 30, 31])
      c.set(x, y, noise(Math.floor(x / 4), edgeY, 77) > 0.72 ? f.palette[1] : f.palette[0]);
  }
  for (const y of [0, 1, 30, 31]) {
    const edgeY = y >= 30 ? y - 30 : y;
    for (let x = 2; x < 30; x++)
      c.set(x, y, noise(Math.floor(x / 4), edgeY, 77) > 0.72 ? f.palette[1] : f.palette[0]);
  }
  // Vertical board separators, two pixels wide, every 8px.
  for (const x of [0, 8, 16, 24]) {
    c.rect(x, 0, 1, 32, f.edge);
    c.rect(x + 1, 0, 1, 32, f.hi);
  }
}

const FLOOR = {
  stall: {
    palette: ['woodLight', 'woodMid', 'caramelFur', 'woodDark', 'shoyuDark', 'slate', 'stone'],
    edge: 'woodMid',
    hi: 'woodLight',
  },
  small_shop: {
    palette: [
      'woodMid',
      'caramelFur',
      'woodLight',
      'shoyuDark',
      'woodDark',
      'warmIvory',
      'parchment',
    ],
    edge: 'shoyuDark',
    hi: 'caramelFur',
  },
  ramen_bar: {
    palette: ['woodDark', 'woodUmber', 'shoyuDark', 'ink', 'charcoalFur', 'slate', 'shadowSlate'],
    edge: 'woodUmber',
    hi: 'woodDark',
  },
  grand_hall: {
    palette: ['tatami', 'parchment', 'warmIvory', 'woodDark', 'woodMid', 'slate', 'shadowSlate'],
    edge: 'woodDark',
    hi: 'woodMid',
  },
};

function floor(tier, variant) {
  const f = FLOOR[tier];
  const c = new CanvasV2(32, 32);
  planks(c, variant + TIERS.indexOf(tier) * 10 + 1, f.palette);
  floorMotif(c, tier, variant, f.palette);
  floorEdges(c, f);
  return c.toImage();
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
