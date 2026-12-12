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
  c.rect(0, 0, 32, 32, 'woodMid');
  c.rect(0, 0, 32, 2, 'woodLight');
  c.rect(0, 30, 32, 2, 'woodDark');
  const seam = [3, 9, 16, 23][i];
  c.rect(seam, 2, 1, 28, 'woodDark');
  c.rect(seam + 1, 2, 1, 28, 'woodLight');
  c.rect(2, 2, 28, 1, 'woodUmber');
  if (i % 2 === 0) {
    c.rect(6, 12, 5, 1, 'woodUmber');
    c.rect(20, 22, 6, 1, 'woodUmber');
  }
  return c.toImage();
}

function wall(i) {
  const c = new CanvasV2(32, 32);
  c.rect(0, 0, 32, 32, i === 0 ? 'woodUmber' : 'woodDark');
  c.rect(0, 0, 32, 3, 'nightDeep');
  c.rect(0, 29, 32, 3, 'shoyuDark');
  for (let x = 3; x < 32; x += 8) c.rect(x, 3, 1, 26, 'shoyuDark');
  c.rect(0, 16, 32, 1, 'woodMid');
  if (i === 1) c.rect(12, 4, 8, 11, 'norenIndigo');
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
