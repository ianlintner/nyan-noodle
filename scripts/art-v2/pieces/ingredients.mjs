// Inventory glyphs for the eight ingredients that have a dedicated icon.
// menma/corn reuse food/top_menma and food/top_corn instead. 32x32, ink rim.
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

// A shared ceramic/bottle backplate keeps the eight icons visually related.
function plate(c) {
  c.ellipse(16, 24, 12, 6, 'parchment');
  c.rect(4, 18, 24, 6, 'warmIvory');
  c.rect(5, 19, 22, 1, 'cream');
  c.rect(5, 24, 22, 1, 'catGrey');
}

const ICONS = {
  noodles(c) {
    c.ellipse(16, 14, 11, 9, 'woodDark');
    c.ellipse(16, 13, 9, 7, 'parchment');
    for (let n = 0; n < 5; n++) {
      const x = 8 + n * 4;
      c.rect(x, 8 + (n % 2), 3, 10, 'cream');
      c.rect(x + 1, 10 + (n % 2), 1, 6, 'brothGold');
    }
    c.rect(12, 18, 8, 2, 'tatami');
  },
  broth_shoyu(c) {
    c.rect(10, 9, 12, 16, 'woodUmber');
    c.rect(11, 10, 10, 13, 'shoyuDark');
    c.rect(13, 5, 6, 4, 'woodLight');
    c.rect(14, 4, 4, 2, 'cream');
    c.rect(12, 12, 8, 3, 'amberSky');
    c.rect(13, 18, 6, 2, 'brothGold');
  },
  broth_miso(c) {
    c.rect(9, 9, 14, 16, 'woodDark');
    c.rect(10, 10, 12, 13, 'misoOrange');
    c.rect(13, 5, 6, 4, 'woodLight');
    c.rect(14, 4, 4, 2, 'cream');
    c.rect(11, 12, 10, 3, 'amberSky');
    c.rect(12, 18, 8, 2, 'brothGold');
    c.rect(14, 15, 4, 1, 'sproutLight');
  },
  broth_tonkotsu(c) {
    c.ellipse(16, 15, 11, 10, 'woodDark');
    c.ellipse(16, 14, 9, 8, 'steamWhite');
    c.ellipse(16, 15, 7, 6, 'warmIvory');
    c.rect(12, 12, 8, 2, 'cream');
    c.rect(14, 18, 5, 2, 'parchment');
    c.rect(15, 6, 2, 3, 'steamWhite');
  },
  chashu(c) {
    c.ellipse(16, 16, 11, 10, 'chashuCrust');
    c.ellipse(15, 15, 9, 8, 'caramelFur');
    c.ellipse(15, 15, 6, 5, 'amberSky');
    c.rect(10, 11, 6, 2, 'cream');
    c.rect(18, 19, 5, 2, 'crimsonDeep');
  },
  egg(c) {
    c.ellipse(16, 16, 10, 11, 'cream');
    c.ellipse(16, 16, 8, 9, 'parchment');
    c.ellipse(16, 18, 6, 7, 'brothGold');
    c.ellipse(16, 19, 4, 4, 'lanternYellow');
    c.rect(12, 8, 5, 2, 'steamWhite');
  },
  nori(c) {
    c.rect(7, 4, 18, 21, 'noriGreen');
    c.rect(9, 6, 14, 17, 'mossDeep');
    for (let y = 8; y < 23; y += 4) c.rect(10, y, 12, 1, 'charcoalFur');
    c.rect(9, 7, 2, 15, 'seafoamGlaze');
    c.rect(21, 7, 2, 15, 'nightBlue');
  },
  scallion(c) {
    for (const [x, y] of [
      [16, 10],
      [10, 18],
      [22, 18],
    ]) {
      c.ellipse(x, y, 6, 6, 'noriGreen');
      c.ellipse(x, y, 4, 4, 'scallion');
      c.ellipse(x - 1, y - 1, 2, 2, 'sproutLight');
    }
  },
};

function icon(id) {
  const c = new CanvasV2(32, 32);
  plate(c);
  ICONS[id](c);
  return outline(c).toImage();
}

export function ingredientIconFrames() {
  return [
    'noodles',
    'broth_shoyu',
    'broth_miso',
    'broth_tonkotsu',
    'chashu',
    'egg',
    'nori',
    'scallion',
  ].map((id) => ({ key: `icon/ing_${id}`, image: icon(id) }));
}
