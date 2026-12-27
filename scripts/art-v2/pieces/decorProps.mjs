// NN-A2.2 themed decor: Zen Garden (koi tank), Lucky Corner (maneki neko,
// gold bell) and Lo-Fi Lounge (turning radio). Animated frames differ in
// every consecutive pair and on wrap-around, with a sealed 1px ink rim.
import { CanvasV2 } from '../canvas.mjs';

// Add exactly one outer ink ring around each opaque silhouette. The original
// edge pixels are left untouched so fine details keep their colour; the new
// ring becomes the frame's perimeter, all ink. Shapes leave a transparent
// margin, so the ring is always in bounds.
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

function sakuraBonsai() {
  return frame(32, 48, (c) => {
    c.rect(9, 36, 14, 9, 'woodDark'); // shallow ceramic pot
    c.rect(8, 34, 16, 3, 'rosewood');
    c.rect(11, 44, 10, 2, 'shadowSlate');
    c.rect(14, 26, 5, 9, 'woodUmber'); // gnarled trunk
    c.rect(10, 23, 6, 4, 'woodMid');
    c.rect(18, 20, 5, 4, 'woodMid');
    c.rect(12, 31, 3, 3, 'shoyuDark');
    c.ellipse(12, 17, 9, 6, 'plumRose'); // billowing blossom cloud
    c.ellipse(22, 15, 7, 5, 'sakura');
    c.ellipse(16, 11, 7, 5, 'paperPink');
    c.ellipse(9, 12, 4, 3, 'blossomPale');
    for (const [x, y] of [
      [8, 18],
      [13, 9],
      [23, 12],
      [19, 19],
      [11, 14],
    ])
      c.rect(x, y, 2, 2, 'blossomPale');
  });
}

function stoneBasin() {
  return frame(32, 32, (c) => {
    c.ellipse(16, 20, 12, 8, 'stone'); // river-stone basin
    c.rect(4, 20, 24, 7, 'slate');
    c.ellipse(16, 20, 9, 5, 'pebbleLight');
    c.ellipse(16, 20, 7, 3, 'tealTile'); // still water
    c.rect(13, 21, 6, 1, 'seafoamGlaze');
    c.rect(8, 27, 16, 2, 'woodUmber'); // mossy base
    c.rect(6, 29, 20, 2, 'mossDeep');
    c.rect(15, 6, 3, 13, 'bambooMid'); // bamboo spout
    c.rect(13, 4, 7, 2, 'bambooMid');
    c.rect(16, 17, 2, 3, 'seafoamGlaze'); // dripping water
  });
}

// Four frames: two koi swim clockwise around the bowl while bubbles rise.
// Fish positions and bubble rows are phase-shifted so no pair is identical.
function koiTank(phase) {
  const fishX = [10, 13, 20, 17][phase];
  const fishY = [20, 17, 19, 23][phase];
  const partnerX = [22, 19, 12, 15][phase];
  const partnerY = [26, 24, 25, 20][phase];
  const bubbleY = [23, 18, 25, 20][phase];
  return frame(32, 48, (c) => {
    c.rect(4, 8, 24, 36, 'woodDark'); // walnut cabinet
    c.rect(5, 9, 22, 3, 'woodLight');
    c.rect(6, 14, 20, 22, 'tealTile'); // glowing blue tank
    c.rect(7, 15, 18, 20, 'seafoamGlaze');
    c.rect(8, 16, 16, 18, 'norenIndigo'); // water depth
    c.rect(8, 16, 16, 2, 'tealTile'); // glass surface glint
    c.rect(8, 20, 16, 2, 'seafoamGlaze'); // lit band lifts the water on night ground
    c.rect(7, 15, 2, 19, 'pebbleLight'); // left glass edge
    c.rect(24, 15, 1, 19, 'pebbleLight'); // right glass edge lifts the tank off the night ground
    c.rect(8, 33, 16, 2, 'mossDeep'); // gravel bed
    c.rect(10, 34, 4, 1, 'stone');
    c.rect(19, 34, 3, 1, 'pebbleLight');
    // Koi 1: cream body with a crimson back patch and a split tail.
    c.ellipse(fishX, fishY, 4, 2, 'cream');
    c.rect(fishX - 1, fishY - 1, 3, 1, 'misoOrange');
    c.rect(fishX - 3, fishY - 1, 2, 3, 'brothGold');
    c.set(fishX + 3, fishY - 1, 'ink');
    // Koi 2: smaller pale fish swimming the opposite way.
    c.ellipse(partnerX, partnerY, 3, 2, 'blossomPale');
    c.rect(partnerX, partnerY - 1, 2, 1, 'sakura');
    c.rect(partnerX + 2, partnerY, 2, 2, 'cream');
    // Rising bubbles: three columns whose heights change with the phase.
    c.rect(11, bubbleY, 2, 2, 'pebbleLight');
    c.rect(17, bubbleY + 4, 2, 2, 'seafoamGlaze');
    c.rect(21, bubbleY + 2, 2, 2, 'pebbleLight');
    c.rect(6, 38, 20, 4, 'woodMid'); // cabinet drawers
    c.rect(9, 39, 5, 2, 'woodUmber');
    c.rect(18, 39, 5, 2, 'woodUmber');
    c.rect(6, 45, 20, 2, 'shadowSlate');
  });
}

// Two frames: the beckoning paw lifts and the tail/head tilt with it.
function manekiNeko(phase) {
  const pawY = phase === 0 ? 22 : 17;
  return frame(32, 48, (c) => {
    c.rect(8, 38, 17, 7, 'crimsonDeep'); // cushion pedestal
    c.rect(9, 37, 15, 2, 'misoOrange');
    c.ellipse(16, 30, 9, 9, 'catWhite'); // round body
    c.ellipse(16, 17, 9, 8, 'catWhite'); // head
    c.rect(8, 9, 5, 6, 'catWhite'); // pointed ears
    c.rect(19, 9, 5, 6, 'catWhite');
    c.rect(10, 11, 2, 3, 'paperPink');
    c.rect(20, 11, 2, 3, 'paperPink');
    c.rect(12, 16, 2, 2, 'ink'); // eyes
    c.rect(18, 16, 2, 2, 'ink');
    c.rect(15, 19, 2, 1, 'sakura'); // nose
    c.rect(14, 22, 5, 2, 'crimsonDeep'); // collar
    c.rect(16, 24, 2, 3, 'brothGold'); // bell
    // Raised beckoning paw: its tip is three rows higher in frame 1.
    c.rect(22, pawY, 5, 11, 'catWhite');
    c.ellipse(24, pawY + 1, 4, 3, 'catWhite');
    c.rect(23, pawY + 2, 2, 1, 'caramelFur');
    c.rect(7, 26, 5, 11, 'catWhite'); // resting paw
    c.rect(8, 35, 4, 2, 'caramelFur');
    c.rect(24, 28, 4, 9, 'catWhite'); // curled tail
    c.rect(25, 26, 3, 3, 'catWhite');
    c.rect(11, 36, 12, 2, 'cream'); // gold coin plaque
    c.rect(14, 37, 6, 1, 'brothGold');
  });
}

function goldBell() {
  return frame(32, 32, (c) => {
    c.rect(13, 2, 6, 3, 'woodDark'); // hanging mount
    c.rect(15, 5, 2, 3, 'crimsonDeep'); // cord
    c.ellipse(16, 14, 8, 7, 'brothGold'); // polished bell
    c.rect(8, 13, 16, 6, 'lanternYellow');
    c.rect(10, 19, 12, 2, 'misoOrange');
    c.rect(7, 12, 3, 8, 'caramelFur'); // rim shadow
    c.rect(22, 12, 3, 8, 'caramelFur');
    c.rect(13, 7, 6, 2, 'glowPale'); // highlight
    c.rect(15, 21, 2, 5, 'crimsonDeep'); // tassel knot
    c.rect(13, 26, 6, 2, 'misoOrange');
    c.rect(15, 28, 2, 2, 'crimsonDeep');
  });
}

// Three frames: reel spokes rotate and the VU needle sweeps right then back.
function lofiRadio(phase) {
  const spoke = [0, 1, 2][phase];
  const needle = [12, 18, 15][phase];
  return frame(32, 32, (c) => {
    c.rect(2, 6, 28, 22, 'woodDark'); // walnut cabinet
    c.rect(3, 7, 26, 20, 'woodMid');
    c.rect(3, 7, 26, 2, 'caramelFur'); // veneer highlight
    c.rect(4, 11, 24, 12, 'shoyuDark'); // recessed deck
    c.ellipse(10, 17, 6, 6, 'stone'); // reel housings
    c.ellipse(22, 17, 6, 6, 'stone');
    c.ellipse(10, 17, 4, 4, 'cream');
    c.ellipse(22, 17, 4, 4, 'cream');
    for (const cx of [10, 22]) {
      // True rotation around the fixed hub: a diameter at 0/60/120 degrees.
      const angle = (spoke * Math.PI) / 3;
      for (let r = -4; r <= 4; r++) {
        const x = cx + Math.round(r * Math.cos(angle));
        const y = 17 + Math.round(r * Math.sin(angle));
        c.set(x, y, 'woodUmber');
      }
      c.rect(cx - 1, 16, 2, 2, 'ink'); // hub stays centred in every phase
    }
    c.rect(5, 24, 22, 3, 'woodLight'); // dial rail
    c.rect(6, 25, 10, 1, 'seafoamGlaze'); // glowing VU scale
    c.rect(needle, 24, 1, 3, 'lanternYellow'); // sweeping needle
    c.rect(24, 24, 3, 3, 'misoOrange'); // tuning knob
    c.rect(5, 29, 22, 2, 'woodUmber'); // grounded feet
  });
}

/** 12 NN-A2.2 Zen/Lucky/Lounge frames in manifest order. */
export function decorPropFrames() {
  return [
    { key: 'prop/sakura_bonsai', image: sakuraBonsai() },
    { key: 'prop/stone_basin', image: stoneBasin() },
    { key: 'prop/koi_tank_0', image: koiTank(0) },
    { key: 'prop/koi_tank_1', image: koiTank(1) },
    { key: 'prop/koi_tank_2', image: koiTank(2) },
    { key: 'prop/koi_tank_3', image: koiTank(3) },
    { key: 'prop/maneki_neko_0', image: manekiNeko(0) },
    { key: 'prop/maneki_neko_1', image: manekiNeko(1) },
    { key: 'prop/gold_bell', image: goldBell() },
    { key: 'prop/lofi_radio_0', image: lofiRadio(0) },
    { key: 'prop/lofi_radio_1', image: lofiRadio(1) },
    { key: 'prop/lofi_radio_2', image: lofiRadio(2) },
  ];
}
