// NN-A2.2 core kitchen/seating, Izakaya, hearth and venue-atmosphere props.
// All pixels are PALETTE_V2 tokens; every frame gets a sealed 1px ink rim.
// Silhouettes are intentionally different (tall barrels, low quilts, split
// banners, hanging chimes) so all pieces read apart at contact-sheet scale.
import { CanvasV2 } from '../canvas.mjs';

// Add exactly one outer ink ring around each opaque silhouette. The original
// edge pixels are left untouched so fine details (chime strings, highlights)
// keep their colour; the new ring becomes the frame's perimeter, all ink.
// Every shape leaves a transparent margin, so the ring is always in bounds.
function seal(c) {
  const solid = (x, y) => c.inside(x, y) && c.at(x, y)[3] !== 0;
  const outside = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))
        outside.push([x, y]);
    }
  for (const [x, y] of outside) c.set(x, y, 'ink');
  return c.toImage();
}

const frame = (w, h, draw) => {
  const c = new CanvasV2(w, h);
  draw(c);
  return seal(c);
};

function barCounter() {
  return frame(32, 48, (c) => {
    c.rect(2, 5, 28, 41, 'woodMid');
    c.rect(1, 3, 30, 4, 'woodDark'); // overhanging lacquer top
    c.rect(2, 3, 28, 1, 'woodLight');
    c.rect(3, 9, 26, 2, 'parchment'); // bar lip
    for (const x of [5, 16, 26]) c.rect(x, 13, 3, 31, 'woodDark'); // panelling
    c.rect(8, 19, 16, 12, 'shoyuDark');
    c.rect(10, 21, 12, 8, 'caramelFur');
    c.rect(13, 24, 6, 3, 'brothGold'); // shop seal
    c.rect(4, 43, 24, 3, 'woodUmber'); // grounded foot rail
    c.rect(6, 46, 20, 1, 'shadowSlate');
  });
}

function booth() {
  return frame(64, 48, (c) => {
    c.rect(2, 2, 60, 38, 'woodDark'); // high backed bench
    c.rect(4, 4, 56, 32, 'crimsonDeep');
    c.rect(7, 6, 50, 12, 'plumRose'); // upholstered back
    c.rect(7, 20, 50, 11, 'rosewood');
    for (const x of [20, 43]) c.rect(x, 6, 2, 25, 'woodDark'); // tuft seams
    c.rect(2, 37, 60, 7, 'woodMid'); // seat slab
    c.rect(4, 38, 56, 2, 'caramelFur');
    for (const x of [8, 32, 54]) c.rect(x, 44, 4, 3, 'woodUmber');
    c.rect(3, 46, 58, 1, 'shoyuDark');
  });
}

function bigPot() {
  return frame(32, 48, (c) => {
    c.ellipse(16, 16, 13, 7, 'slate'); // broad iron cauldron
    c.ellipse(16, 14, 11, 5, 'stone');
    c.ellipse(16, 14, 9, 3, 'shoyuDark'); // steaming broth
    c.ellipse(16, 13, 6, 2, 'brothGold');
    c.rect(3, 16, 26, 20, 'charcoalFur');
    c.rect(5, 18, 22, 3, 'slate');
    c.rect(9, 22, 14, 3, 'shadowSlate'); // iron bands
    c.rect(9, 30, 14, 3, 'shadowSlate');
    c.rect(6, 36, 20, 7, 'woodUmber'); // hearth base
    c.rect(9, 38, 14, 3, 'misoOrange'); // ember mouth
    c.rect(13, 39, 6, 1, 'glowPale');
    c.rect(6, 44, 20, 2, 'woodDark');
    for (const [x, y] of [
      [10, 7],
      [17, 5],
      [23, 8],
    ])
      c.rect(x, y, 2, 4, 'steamWhite');
  });
}

function sink() {
  return frame(32, 48, (c) => {
    c.rect(3, 7, 26, 5, 'stone'); // wide rim
    c.rect(5, 8, 22, 3, 'pebbleLight');
    c.rect(5, 12, 22, 17, 'tealTile'); // basin
    c.rect(7, 14, 18, 12, 'seafoamGlaze');
    c.rect(9, 21, 14, 4, 'norenIndigo'); // water shadow
    c.rect(13, 3, 3, 7, 'slate'); // tall gooseneck tap
    c.rect(12, 2, 7, 2, 'stone');
    c.rect(17, 3, 2, 5, 'pebbleLight');
    c.rect(2, 28, 28, 3, 'woodMid'); // counter apron
    c.rect(5, 31, 22, 13, 'woodDark');
    c.rect(9, 35, 4, 6, 'woodUmber'); // cupboard doors
    c.rect(19, 35, 4, 6, 'woodUmber');
    c.rect(5, 45, 22, 2, 'shadowSlate');
  });
}

function steamer() {
  return frame(32, 48, (c) => {
    c.rect(4, 12, 24, 6, 'woodLight'); // stacked bamboo basket
    c.rect(3, 11, 26, 2, 'caramelFur');
    c.rect(4, 18, 24, 7, 'woodMid');
    c.rect(3, 17, 26, 2, 'woodLight');
    c.rect(4, 25, 24, 7, 'woodLight');
    c.rect(3, 24, 26, 2, 'caramelFur');
    for (let y = 13; y < 31; y += 6)
      for (let x = 6; x < 27; x += 5) c.rect(x, y, 4, 1, 'shoyuDark'); // weave
    c.ellipse(16, 9, 11, 3, 'tatami'); // lid dome
    c.rect(14, 4, 4, 3, 'woodDark'); // knob
    c.rect(8, 32, 16, 11, 'woodDark'); // stand
    c.rect(6, 43, 20, 3, 'woodUmber');
    for (const [x, y] of [
      [9, 3],
      [19, 2],
    ])
      c.rect(x, y, 2, 3, 'steamWhite');
  });
}

function condiment() {
  return frame(32, 32, (c) => {
    c.rect(2, 26, 28, 4, 'woodDark'); // tray
    c.rect(3, 25, 26, 1, 'woodLight');
    c.rect(5, 12, 7, 14, 'shoyuDark'); // soy bottle
    c.rect(6, 10, 5, 3, 'woodUmber');
    c.rect(6, 8, 5, 2, 'parchment'); // label
    c.rect(7, 16, 3, 5, 'brothGold');
    c.rect(15, 17, 7, 9, 'chiliRed'); // chilli jar
    c.rect(16, 15, 5, 2, 'stone');
    c.rect(16, 20, 5, 3, 'misoOrange');
    c.rect(25, 9, 4, 17, 'bambooMid'); // scallion pot
    c.ellipse(26, 8, 3, 3, 'scallion');
    c.rect(25, 26, 4, 1, 'tealTile');
  });
}

function waitBench() {
  return frame(64, 32, (c) => {
    c.rect(2, 9, 60, 5, 'woodLight'); // long low seat
    c.rect(2, 8, 60, 1, 'caramelFur');
    c.rect(4, 14, 56, 3, 'woodDark');
    c.rect(4, 17, 56, 4, 'tatami'); // woven cushion strip
    for (let x = 6; x < 58; x += 6) c.rect(x, 17, 1, 4, 'shoyuDark');
    for (const x of [8, 32, 54]) c.rect(x, 21, 4, 8, 'woodUmber');
    c.rect(3, 28, 58, 2, 'woodDark'); // continuous foot rail
  });
}

function menuBoard() {
  return frame(32, 48, (c) => {
    c.rect(3, 1, 26, 3, 'woodLight'); // hanging rail
    c.rect(2, 4, 28, 39, 'woodDark');
    c.rect(4, 6, 24, 35, 'shoyuDark');
    c.rect(5, 7, 22, 33, 'mossDeep'); // chalkboard
    c.rect(7, 10, 12, 2, 'cream');
    c.rect(7, 15, 17, 1, 'pebbleLight');
    c.rect(7, 19, 14, 2, 'cream');
    c.rect(7, 25, 18, 1, 'pebbleLight');
    c.rect(7, 29, 11, 2, 'lanternYellow'); // today's special
    c.rect(9, 35, 14, 2, 'sakura');
    c.rect(4, 43, 24, 3, 'woodUmber'); // sill contact
  });
}

function norenBanner() {
  return frame(64, 32, (c) => {
    c.rect(1, 1, 62, 4, 'woodDark'); // banner pole
    c.rect(2, 1, 60, 1, 'woodLight');
    c.rect(2, 5, 60, 22, 'norenIndigo');
    c.rect(2, 5, 60, 2, 'duskPeriwinkle');
    c.rect(3, 25, 58, 1, 'duskPeriwinkle'); // lit hem reads on the night ground
    c.rect(3, 26, 58, 1, 'pebbleLight');
    for (const x of [22, 42]) c.rect(x, 6, 2, 21, 'nightBlue'); // panel splits
    c.rect(6, 12, 9, 8, 'cream'); // painted bowl marks
    c.ellipse(10, 11, 5, 2, 'cream');
    c.rect(27, 12, 9, 8, 'sakura');
    c.ellipse(31, 11, 5, 2, 'sakura');
    c.rect(48, 12, 9, 8, 'lanternYellow');
    c.ellipse(52, 11, 5, 2, 'lanternYellow');
    c.rect(2, 27, 60, 3, 'crimsonDeep'); // lower hem
    c.rect(4, 30, 56, 1, 'shoyuDark');
  });
}

function kotatsuBooth() {
  return frame(64, 48, (c) => {
    c.rect(3, 2, 58, 26, 'woodDark'); // bench back
    c.rect(5, 4, 54, 22, 'caramelFur');
    c.rect(8, 6, 48, 8, 'paperPink');
    c.rect(3, 28, 58, 10, 'parchment'); // warm quilt drape
    c.rect(4, 29, 56, 7, 'cream');
    for (let x = 6; x < 58; x += 7) c.rect(x, 29, 1, 8, 'rosewood'); // quilt stitches
    c.rect(5, 36, 54, 3, 'misoOrange'); // heater glow under quilt
    c.rect(6, 39, 52, 3, 'woodMid'); // low table frame
    for (const x of [10, 51]) c.rect(x, 42, 4, 4, 'woodUmber');
    c.rect(5, 45, 54, 2, 'woodDark');
  });
}

function lanternGarland() {
  return frame(64, 32, (c) => {
    c.rect(1, 2, 62, 2, 'woodDark'); // cord
    for (let i = 0; i < 5; i++) {
      const x = 4 + i * 12;
      c.rect(x + 4, 4, 2, 3, 'ink'); // hanger
      c.rect(x, 7, 10, 14, 'crimsonDeep');
      c.rect(x + 1, 8, 8, 12, 'misoOrange');
      c.rect(x + 2, 10, 6, 8, 'lanternYellow');
      c.rect(x + 4, 12, 2, 3, 'glowPale');
      c.rect(x + 1, 21, 8, 2, 'woodDark');
      c.rect(x + 4, 23, 2, 3, 'woodUmber'); // tassel
    }
    c.rect(1, 28, 62, 2, 'woodUmber'); // ground-anchoring shelf
  });
}

function cushionTable() {
  return frame(64, 32, (c) => {
    c.rect(3, 5, 58, 9, 'woodLight'); // low tabletop
    c.rect(4, 4, 56, 1, 'parchment');
    c.rect(5, 14, 54, 4, 'woodDark');
    c.rect(8, 18, 48, 8, 'tatami'); // floor cushions
    c.rect(9, 19, 21, 6, 'sproutLight');
    c.rect(34, 19, 21, 6, 'bambooMid');
    c.rect(19, 15, 4, 3, 'brothGold'); // teacup on the table
    c.rect(41, 15, 4, 3, 'seafoamGlaze');
    for (const x of [6, 32, 58]) c.rect(x, 26, 4, 4, 'woodUmber');
    c.rect(4, 29, 56, 2, 'woodDark');
  });
}

function sakeBarrel() {
  return frame(32, 48, (c) => {
    c.rect(4, 10, 24, 35, 'woodMid'); // fat barrel body
    c.ellipse(16, 10, 12, 4, 'woodLight');
    c.ellipse(16, 9, 9, 2, 'parchment'); // sealed top
    c.rect(4, 17, 24, 3, 'slate'); // iron hoops
    c.rect(4, 32, 24, 3, 'slate');
    c.rect(5, 18, 22, 1, 'pebbleLight');
    c.rect(5, 33, 22, 1, 'pebbleLight');
    c.rect(10, 22, 12, 8, 'cream'); // paper label
    c.rect(12, 24, 8, 2, 'crimsonDeep');
    c.rect(13, 27, 6, 1, 'ink');
    c.rect(6, 45, 20, 2, 'woodDark');
  });
}

function lanternStand() {
  return frame(32, 48, (c) => {
    c.rect(6, 3, 20, 4, 'woodDark'); // cap
    c.rect(8, 7, 16, 20, 'lanternYellow'); // paper lantern stack
    c.rect(9, 8, 14, 18, 'brothGold');
    for (const y of [12, 18, 24]) c.rect(9, y, 14, 1, 'misoOrange');
    c.rect(10, 14, 12, 4, 'cream'); // painted kanji panel
    c.rect(13, 15, 6, 2, 'crimsonDeep');
    c.rect(8, 27, 16, 3, 'woodUmber');
    c.rect(14, 30, 4, 12, 'woodDark'); // pole
    c.rect(8, 42, 16, 3, 'woodUmber'); // broad base
    c.rect(9, 45, 14, 2, 'shadowSlate');
  });
}

function umbrellaStand() {
  return frame(32, 48, (c) => {
    c.rect(7, 2, 3, 34, 'bambooMid'); // closed umbrella shafts
    c.rect(13, 1, 3, 35, 'rosewood');
    c.rect(20, 3, 3, 33, 'woodLight');
    for (const x of [7, 13, 20]) c.rect(x, 10, 1, 22, 'pebbleLight'); // lit shafts on night ground
    c.rect(6, 2, 5, 7, 'plumRose'); // folded canopy tips
    c.rect(12, 1, 5, 6, 'crimsonDeep');
    c.rect(19, 3, 5, 6, 'norenIndigo');
    c.rect(5, 34, 22, 10, 'tealTile'); // glazed stand
    c.rect(6, 35, 20, 2, 'seafoamGlaze');
    c.rect(7, 40, 18, 2, 'norenIndigo'); // water at the bottom
    c.rect(6, 44, 20, 3, 'woodUmber');
  });
}

function shojiScreen() {
  return frame(64, 48, (c) => {
    c.rect(2, 2, 60, 43, 'woodDark'); // folding screen frame
    c.rect(4, 4, 56, 39, 'parchment'); // translucent paper
    for (const x of [22, 42]) c.rect(x, 4, 3, 39, 'woodMid'); // folds
    for (const y of [17, 31]) {
      c.rect(4, y, 18, 2, 'woodMid');
      c.rect(25, y, 17, 2, 'woodMid');
      c.rect(45, y, 15, 2, 'woodMid');
    }
    c.rect(7, 20, 12, 9, 'paperPink'); // sakura seen through paper
    c.ellipse(13, 22, 5, 4, 'blossomPale');
    c.rect(30, 7, 9, 8, 'bambooMid'); // garden silhouette
    c.rect(50, 34, 8, 7, 'mossDeep');
    c.rect(2, 45, 60, 2, 'woodUmber');
  });
}

function catShrine() {
  return frame(32, 48, (c) => {
    c.rect(3, 1, 26, 3, 'woodDark'); // shrine roof ridge
    c.rect(1, 4, 30, 5, 'crimsonDeep');
    c.rect(2, 4, 28, 1, 'misoOrange');
    c.rect(5, 9, 22, 3, 'woodLight');
    c.rect(6, 12, 20, 19, 'parchment'); // shrine alcove
    c.rect(8, 14, 16, 15, 'cream');
    c.ellipse(16, 21, 6, 5, 'catWhite'); // little guardian cat
    c.rect(11, 19, 3, 3, 'ink'); // ears
    c.rect(19, 19, 3, 3, 'ink');
    c.rect(14, 21, 1, 1, 'ink');
    c.rect(18, 21, 1, 1, 'ink');
    c.rect(15, 24, 3, 1, 'sakura');
    c.rect(9, 31, 14, 5, 'woodMid'); // offering ledge
    c.rect(11, 29, 4, 2, 'brothGold');
    c.rect(18, 29, 4, 2, 'brothGold');
    c.rect(7, 36, 18, 8, 'woodDark'); // pedestal
    c.rect(5, 44, 22, 3, 'woodUmber');
  });
}

// Three frames: the sakura slip swings left, centre, right on its string.
function furinChime(phase) {
  const dx = [0, -2, 2][phase];
  return frame(32, 32, (c) => {
    c.rect(2, 1, 28, 2, 'woodDark'); // hanging bar
    c.rect(15 - dx, 3, 2, 4, 'pebbleLight'); // bright string on night ground
    c.ellipse(16 - dx, 9, 5, 4, 'seafoamGlaze'); // glass bell
    c.rect(12 - dx, 8, 8, 1, 'pebbleLight'); // lit rim separates the bell on night ground
    c.rect(12 - dx, 9, 8, 5, 'tealTile');
    c.ellipse(16 - dx, 14, 4, 2, 'norenIndigo');
    c.rect(13 - dx, 5, 3, 2, 'pebbleLight'); // specular glint
    c.rect(14 - dx, 16, 4, 2, 'crimsonDeep');
    // Sakura paper slip trails behind the bell as it sways.
    c.rect(14 - dx, 18, 5, 8, 'paperPink');
    c.rect(15 - dx, 20, 3, 3, 'sakura');
    c.rect(15 - dx, 26, 3, 2, 'blossomPale');
    c.rect(19 - dx, 19, 1, 6, 'cream'); // lit slip edge reads on dark ground
    c.rect(8 + dx, 29, 16, 1, 'pebbleLight'); // visible ground shadow
  });
}

/** 20 NN-A2.2 shop/atmosphere frames in manifest order. */
export function shopPropFrames() {
  return [
    { key: 'prop/bar_counter', image: barCounter() },
    { key: 'prop/booth', image: booth() },
    { key: 'prop/big_pot', image: bigPot() },
    { key: 'prop/sink', image: sink() },
    { key: 'prop/steamer', image: steamer() },
    { key: 'prop/condiment', image: condiment() },
    { key: 'prop/wait_bench', image: waitBench() },
    { key: 'prop/menu_board', image: menuBoard() },
    { key: 'prop/noren_banner', image: norenBanner() },
    { key: 'prop/kotatsu_booth', image: kotatsuBooth() },
    { key: 'prop/lantern_garland', image: lanternGarland() },
    { key: 'prop/cushion_table', image: cushionTable() },
    { key: 'prop/sake_barrel', image: sakeBarrel() },
    { key: 'prop/lantern_stand', image: lanternStand() },
    { key: 'prop/umbrella_stand', image: umbrellaStand() },
    { key: 'prop/shoji_screen', image: shojiScreen() },
    { key: 'prop/cat_shrine', image: catShrine() },
    { key: 'prop/furin_chime_0', image: furinChime(0) },
    { key: 'prop/furin_chime_1', image: furinChime(1) },
    { key: 'prop/furin_chime_2', image: furinChime(2) },
  ];
}
