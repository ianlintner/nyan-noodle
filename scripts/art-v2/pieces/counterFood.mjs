// Counter food: two 64x64 broth bowls, three 24x20 table bowls and six
// 48x48 topping overlays. Upper-left key light, 1px ink perimeter throughout.
import { CanvasV2 } from '../canvas.mjs';

function outline(c) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < c.w && y < c.h && c.at(x, y)[3] !== 0;
  const edge = [];
  const add = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (!solid(x, y)) {
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))
          add.push([x, y]);
        continue;
      }
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))
        edge.push([x, y]);
    }
  for (const [x, y] of edge) c.set(x, y, 'ink');
  for (const [x, y] of add) c.set(x, y, 'ink');
  return c;
}

const BROTH = {
  shoyu: { deep: 'shoyuDark', mid: 'woodMid', glint: 'amberSky' },
  miso: { deep: 'woodUmber', mid: 'misoOrange', glint: 'brothGold' },
  tonkotsu: { deep: 'warmIvory', mid: 'parchment', glint: 'cream' },
};

function counterBowl(kind) {
  const c = new CanvasV2(64, 64);
  const b = BROTH[kind];
  // Deep ceramic bowl with a broad foot, bright inner rim and hard 3-tone body.
  c.ellipse(32, 46, 23, 14, 'catWhite');
  c.rect(9, 26, 46, 20, 'catWhite');
  c.rect(11, 28, 42, 2, 'steamWhite');
  c.rect(10, 27, 3, 16, 'catGrey');
  c.rect(51, 28, 4, 16, 'stone');
  c.rect(12, 43, 40, 3, 'catGrey');
  c.ellipse(32, 25, 24, 7, 'catWhite');
  c.ellipse(32, 24, 21, 5, b.deep);
  c.ellipse(32, 24, 19, 4, b.mid);
  // Layered toppings: noodles, chashu disc, egg half, nori sheet, scallion.
  for (let n = 0; n < 5; n++) {
    const x = 20 + n * 6;
    c.rect(x, 22 + (n % 2), 4, 1, 'cream');
    c.rect(x + 1, 23 + (n % 2), 2, 1, b.glint);
  }
  c.ellipse(23, 22, 5, 3, 'chashuCrust');
  c.ellipse(23, 21, 4, 2, 'caramelFur');
  c.ellipse(42, 23, 4, 3, 'cream');
  c.ellipse(42, 23, 2, 2, 'brothGold');
  c.rect(31, 18, 6, 4, 'noriGreen');
  c.rect(32, 19, 4, 2, 'mossDeep');
  c.rect(16, 25, 3, 2, 'scallion');
  c.rect(47, 25, 3, 2, 'scallion');
  if (kind === 'miso') c.rect(37, 27, 4, 1, 'sproutLight');
  if (kind === 'shoyu') c.rect(28, 27, 4, 1, 'noriGreen');
  // Decorative red band and grounded foot.
  c.rect(18, 42, 28, 2, 'chiliRed');
  c.rect(19, 43, 26, 1, 'crimsonDeep');
  c.rect(25, 58, 14, 2, 'catGrey');
  c.rect(27, 60, 10, 1, 'stone');
  return outline(c).toImage();
}

function tableBowl(kind) {
  const c = new CanvasV2(24, 20);
  if (kind === 'empty') {
    c.ellipse(12, 14, 9, 5, 'catWhite');
    c.rect(3, 7, 18, 7, 'catWhite');
    c.rect(4, 8, 16, 2, 'steamWhite');
    c.rect(19, 8, 2, 5, 'stone');
    c.ellipse(12, 7, 9, 3, 'catWhite');
    c.ellipse(12, 7, 7, 2, 'slate');
    c.ellipse(12, 7, 5, 1, 'shadowSlate');
    c.rect(7, 14, 10, 1, 'chiliRed');
    c.rect(9, 18, 6, 1, 'catGrey');
    return outline(c).toImage();
  }
  const b = BROTH[kind];
  c.ellipse(12, 14, 9, 5, 'catWhite');
  c.rect(3, 7, 18, 7, 'catWhite');
  c.rect(4, 8, 16, 1, 'steamWhite');
  c.rect(19, 8, 2, 5, 'stone');
  c.ellipse(12, 7, 9, 3, 'catWhite');
  c.ellipse(12, 7, 7, 2, b.deep);
  c.ellipse(12, 7, 6, 2, b.mid);
  c.rect(7, 6, 4, 1, 'cream');
  c.rect(13, 7, 3, 1, 'parchment');
  c.rect(11, 5, 2, 1, 'noriGreen');
  c.set(16, 6, 'scallion');
  c.rect(7, 14, 10, 1, 'chiliRed');
  c.rect(9, 18, 6, 1, 'catGrey');
  return outline(c).toImage();
}

const TOPPINGS = {
  chashu(c) {
    c.ellipse(24, 25, 18, 17, 'chashuCrust');
    c.ellipse(23, 23, 15, 14, 'caramelFur');
    c.ellipse(22, 22, 11, 10, 'amberSky');
    for (const [x, y] of [
      [15, 20],
      [29, 18],
      [21, 31],
      [32, 29],
    ])
      c.rect(x, y, 6, 2, 'chashuCrust');
    c.rect(13, 14, 8, 2, 'cream'); // fat marbling
    c.rect(28, 26, 5, 2, 'crimsonDeep');
  },
  egg(c) {
    c.ellipse(24, 25, 16, 18, 'cream');
    c.ellipse(24, 25, 13, 15, 'parchment');
    c.ellipse(24, 26, 9, 11, 'brothGold');
    c.ellipse(24, 28, 5, 6, 'lanternYellow');
    c.rect(19, 15, 4, 2, 'steamWhite');
  },
  nori(c) {
    c.rect(10, 6, 28, 36, 'noriGreen');
    c.rect(12, 8, 24, 32, 'mossDeep');
    for (let y = 10; y < 40; y += 5) c.rect(13, y, 22, 1, 'charcoalFur');
    c.rect(12, 9, 2, 30, 'seafoamGlaze');
    c.rect(35, 9, 2, 30, 'nightBlue');
  },
  scallion(c) {
    for (let n = 0; n < 5; n++) {
      const cx = 14 + (n % 3) * 10;
      const cy = 15 + Math.floor(n / 3) * 14;
      c.ellipse(cx, cy, 7, 6, 'noriGreen');
      c.ellipse(cx, cy, 5, 4, 'scallion');
      c.ellipse(cx - 1, cy - 1, 2, 2, 'sproutLight');
    }
    c.ellipse(34, 34, 7, 6, 'noriGreen');
    c.ellipse(34, 34, 5, 4, 'scallion');
  },
  menma(c) {
    for (let n = 0; n < 5; n++) {
      const x = 10 + (n % 2) * 6;
      const y = 8 + n * 7;
      c.rect(x, y, 28, 5, 'woodDark');
      c.rect(x + 1, y + 1, 26, 3, 'woodLight');
      c.rect(x + 2, y + 1, 24, 1, 'parchment');
      c.rect(x + 3, y + 4, 22, 1, 'woodUmber');
    }
  },
  corn(c) {
    for (let n = 0; n < 17; n++) {
      const cx = 9 + (n % 5) * 7 + (Math.floor(n / 5) % 2) * 3;
      const cy = 11 + Math.floor(n / 5) * 9;
      c.ellipse(cx, cy, 4, 4, 'misoOrange');
      c.ellipse(cx - 1, cy - 1, 3, 2, 'brothGold');
      c.set(cx - 1, cy - 1, 'glowPale');
    }
  },
};

function topping(id) {
  const c = new CanvasV2(48, 48);
  TOPPINGS[id](c);
  return outline(c).toImage();
}

export function counterFoodFrames() {
  return [
    { key: 'food/bowl_shoyu_counter', image: counterBowl('shoyu') },
    { key: 'food/bowl_miso_counter', image: counterBowl('miso') },
    { key: 'food/bowl_empty_table', image: tableBowl('empty') },
    { key: 'food/bowl_shoyu_table', image: tableBowl('shoyu') },
    { key: 'food/bowl_miso_table', image: tableBowl('miso') },
    ...['chashu', 'egg', 'nori', 'scallion', 'menma', 'corn'].map((id) => ({
      key: `food/top_${id}`,
      image: topping(id),
    })),
  ];
}
