// Cart corner: four floor tiles, two wall tiles, lantern bracket, shadow ellipse.
// All frames share the keys and sizes from the shared frame table.
import { CanvasV2 } from '../canvas.mjs';

function outline(c) {
  const add = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (c.at(x, y)[3] !== 0) continue;
      if (c.at(x - 1, y)[3] || c.at(x + 1, y)[3] || c.at(x, y - 1)[3] || c.at(x, y + 1)[3])
        add.push([x, y]);
    }
  for (const [x, y] of add) c.set(x, y, 'ink');
  return c;
}

function floor(i) {
  const c = new CanvasV2(32, 32);
  // Warm cedar deck with staggered plank joints and a lit top-left bevel.
  c.rect(0, 0, 32, 32, 'woodMid');
  c.rect(0, 0, 32, 2, 'woodLight');
  c.rect(0, 0, 1, 30, 'tatami');
  c.rect(0, 30, 32, 2, 'woodDark');
  c.rect(31, 2, 1, 28, 'woodUmber');
  const seam = [3, 9, 16, 23][i];
  c.rect(seam, 2, 1, 28, 'woodUmber');
  c.rect(seam + 1, 2, 1, 28, 'woodLight');
  c.rect(2, 2, 28, 1, 'shoyuDark');
  // Wood grain: short staggered lines, knots and a warm shadow wear patch.
  for (const [x, y, w] of [
    [5, 7, 7],
    [17, 11, 5],
    [8, 19, 6],
    [22, 25, 5],
  ]) {
    c.rect(x, y, w, 1, 'woodDark');
    c.rect(x + 1, y + 1, Math.max(1, w - 2), 1, 'woodLight');
  }
  if (i % 2 === 0) {
    c.ellipse(16, 15, 3, 2, 'woodUmber');
    c.rect(15, 14, 2, 1, 'shoyuDark');
    c.rect(21, 4, 3, 1, 'tatami');
  } else {
    c.rect(4, 27, 8, 2, 'shoyuDark'); // damp shadow wear
    c.rect(23, 17, 4, 1, 'parchment');
  }
  return c.toImage();
}

function wall(i) {
  const c = new CanvasV2(32, 32);
  // Cedar wainscot below a deep eave, with a stone plinth at the base.
  c.rect(0, 0, 32, 32, i === 0 ? 'woodUmber' : 'woodDark');
  c.rect(0, 0, 32, 3, 'nightDeep');
  c.rect(0, 3, 32, 1, 'woodMid'); // under-eave lit lip
  c.rect(0, 29, 32, 3, 'shoyuDark');
  c.rect(0, 29, 32, 1, 'stone'); // plinth cap
  for (let x = 3; x < 32; x += 8) {
    c.rect(x, 4, 1, 25, 'shoyuDark'); // posts
    c.rect(x + 1, 4, 1, 25, 'woodMid');
  }
  c.rect(0, 16, 32, 1, 'woodMid'); // rail
  c.rect(0, 17, 32, 1, 'woodLight');
  for (const y of [8, 22]) c.rect(1, y, 2, 1, 'parchment'); // grain highlights
  if (i === 1) {
    c.rect(12, 4, 8, 11, 'norenIndigo'); // small shop curtain
    c.rect(13, 5, 6, 1, 'duskPeriwinkle');
    c.rect(15, 8, 2, 3, 'cream');
  }
  return c.toImage();
}

function lantern() {
  const c = new CanvasV2(32, 48);
  // Bracket from the top, lantern hanging at the bottom.
  c.rect(14, 0, 4, 13, 'shoyuDark');
  c.rect(8, 12, 16, 2, 'woodDark');
  c.rect(10, 14, 12, 2, 'woodLight');
  c.rect(12, 16, 8, 3, 'woodUmber');
  c.ellipse(16, 29, 9, 12, 'crimsonDeep');
  c.rect(9, 18, 14, 22, 'crimsonDeep');
  c.rect(11, 20, 10, 18, 'glowPale');
  c.rect(12, 21, 8, 16, 'lanternYellow');
  c.rect(14, 23, 4, 12, 'brothGold');
  c.rect(9, 27, 14, 2, 'woodDark');
  c.rect(9, 35, 14, 2, 'woodDark');
  c.set(16, 11, 'ink');
  return outline(c).toImage();
}

function shadow() {
  const c = new CanvasV2(24, 8);
  c.ellipse(12, 4, 11, 3, 'ink');
  return c.toImage();
}

export function cartFrames() {
  return [
    ...[0, 1, 2, 3].map((i) => ({ key: `tile/cart_floor_${i}`, image: floor(i) })),
    ...[0, 1].map((i) => ({ key: `tile/cart_wall_${i}`, image: wall(i) })),
    { key: 'prop/lantern_bracket', image: lantern() },
    { key: 'fx/shadow_small', image: shadow() },
  ];
}
