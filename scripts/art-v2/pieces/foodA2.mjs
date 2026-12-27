// NN-A2.4: remaining food frames — 2 counter bowls, 2 table bowls, 3 hero
// toppings and the 8 ingredient icons missing from the frozen A1.3 set.
import { CanvasV2 } from '../canvas.mjs';
import { A2_BOWL_IDS, A2_TOPPING_IDS, A2_INGREDIENT_IDS } from '../manifestA2.mjs';
import { inkOutlineA2 } from '../rig/portraitsA2.mjs';

const rim = (c) => inkOutlineA2(c);

const BOWL = {
  yuzu_shio: { glaze: 'tealTile', deep: 'lanternYellow', mid: 'glowPale', rim: 'seafoamGlaze' },
  spicy: { glaze: 'crimsonDeep', deep: 'chashuCrust', mid: 'misoOrange', rim: 'chiliRed' },
};

function counterBowl(kind) {
  const b = BOWL[kind];
  const c = new CanvasV2(64, 64);
  c.ellipse(32, 46, 23, 14, 'catWhite');
  c.rect(9, 26, 46, 20, 'catWhite');
  c.rect(11, 28, 42, 2, 'steamWhite');
  c.rect(10, 27, 3, 16, 'catGrey');
  c.rect(51, 28, 4, 16, 'stone');
  c.rect(12, 43, 40, 3, 'catGrey');
  c.ellipse(32, 25, 24, 7, b.glaze);
  c.ellipse(32, 24, 21, 5, b.deep);
  c.ellipse(32, 24, 19, 4, b.mid);
  for (let n = 0; n < 5; n++) {
    const x = 20 + n * 6;
    c.rect(x, 22 + (n % 2), 4, 1, 'cream');
    c.rect(x + 1, 23 + (n % 2), 2, 1, b.rim);
  }
  c.ellipse(23, 22, 5, 3, 'chashuCrust');
  c.ellipse(23, 21, 4, 2, 'caramelFur');
  c.ellipse(42, 23, 4, 3, 'cream');
  c.ellipse(42, 23, 2, 2, 'brothGold');
  if (kind === 'yuzu_shio') {
    c.ellipse(34, 20, 3, 2, 'lanternYellow');
    c.rect(15, 25, 3, 2, 'seafoamGlaze');
    c.rect(46, 25, 3, 2, 'glowPale');
  } else {
    c.bitmap(31, 17, ['.#.', '###', '.#.'], { '#': 'chiliRed' });
    c.rect(15, 25, 4, 2, 'chashuCrust');
    c.rect(45, 25, 4, 2, 'crimsonDeep');
  }
  c.rect(31, 18, 6, 4, 'noriGreen');
  c.rect(32, 19, 4, 2, 'mossDeep');
  c.rect(18, 42, 28, 2, b.rim);
  c.rect(19, 43, 26, 1, 'woodDark');
  c.rect(25, 58, 14, 2, 'catGrey');
  c.rect(27, 60, 10, 1, 'stone');
  return rim(c).toImage();
}

function tableBowl(kind) {
  const b = BOWL[kind];
  const c = new CanvasV2(24, 20);
  c.ellipse(12, 14, 9, 5, 'catWhite');
  c.rect(3, 7, 18, 7, 'catWhite');
  c.rect(4, 8, 16, 1, 'steamWhite');
  c.rect(19, 8, 2, 5, 'stone');
  c.ellipse(12, 7, 9, 3, b.glaze);
  c.ellipse(12, 7, 7, 2, b.deep);
  c.ellipse(12, 7, 6, 2, b.mid);
  c.rect(7, 6, 4, 1, 'cream');
  c.rect(13, 7, 3, 1, 'parchment');
  if (kind === 'yuzu_shio') {
    c.set(16, 6, 'glowPale');
    c.rect(9, 8, 2, 1, 'seafoamGlaze');
  } else {
    c.set(16, 6, 'chiliRed');
    c.rect(9, 8, 2, 1, 'chashuCrust');
  }
  c.rect(7, 14, 10, 1, b.rim);
  c.rect(9, 18, 6, 1, 'catGrey');
  return rim(c).toImage();
}

const TOPPINGS = {
  chili(c) {
    c.ellipse(24, 25, 17, 16, 'crimsonDeep');
    c.ellipse(23, 24, 14, 13, 'chashuCrust');
    c.ellipse(22, 23, 11, 10, 'chiliRed');
    // One continuous rayu spiral: an Archimedean sweep drawn as connected
    // 1px steps, widening from the centre out to the bowl rim.
    let px = 22;
    let py = 23;
    for (let n = 1; n <= 54; n++) {
      const a = n * 0.34;
      const r = 0.5 + n * 0.23;
      const x = 22 + Math.round(Math.cos(a) * r);
      const y = 23 + Math.round(Math.sin(a) * r * 0.82);
      if (x < 8 || x > 38 || y < 10 || y > 38) break;
      c.set(x, y, n % 5 < 2 ? 'misoOrange' : 'brothGold');
      if (x !== px && y !== py) c.set(x, py, 'misoOrange');
      px = x;
      py = y;
    }
    // Shredded chili threads scattered over the spiral.
    for (const [x, y, dx] of [
      [13, 14, 1],
      [30, 17, -1],
      [18, 33, 1],
      [33, 31, -1],
    ]) {
      c.rect(x, y, 5, 2, 'crimsonDeep');
      c.set(x + (dx > 0 ? 5 : 0), y + 1, 'chashuCrust');
    }
    c.set(18, 18, 'glowPale');
  },
  yuzu(c) {
    // A single curled peel twist, not overlapping citrus discs.
    c.ellipse(24, 24, 16, 14, 'lanternYellow');
    c.ellipse(24, 24, 13, 11, 'glowPale');
    c.ellipse(24, 24, 10, 8, 'brothGold');
    let px = 24;
    let py = 24;
    for (let n = 0; n <= 74; n++) {
      const a = n * 0.25;
      const r = 1 + n * 0.17;
      const x = 24 + Math.round(Math.cos(a) * r);
      const y = 24 + Math.round(Math.sin(a) * r * 0.75);
      if (x < 10 || x > 38 || y < 13 || y > 35) break;
      // The peel is a two-tone ribbon with a bright pith edge.
      c.set(x, y, 'lanternYellow');
      c.set(x, y + 1 <= 46 ? y + 1 : y, 'cream');
      px = x;
      py = y;
    }
    c.set(24, 24, 'seafoamGlaze');
    c.set(px, py, 'glowPale');
  },
  naruto(c) {
    c.ellipse(24, 24, 18, 17, 'cream');
    c.ellipse(24, 24, 15, 14, 'steamWhite');
    c.ellipse(24, 24, 12, 11, 'catWhite');
    // One pink spiral stroke, winding inward, instead of concentric rings.
    let px = 24;
    let py = 24;
    for (let n = 0; n <= 62; n++) {
      const a = n * 0.33;
      const r = 11 - n * 0.16;
      const x = 24 + Math.round(Math.cos(a) * r);
      const y = 24 + Math.round(Math.sin(a) * r * 0.92);
      c.set(x, y, 'sakura');
      if (x !== px && y !== py) c.set(x, py, 'paperPink');
      px = x;
      py = y;
    }
    c.set(24, 24, 'blossomPale');
  },
};

const ING = {
  broth_yuzu(c) {
    c.rect(10, 9, 12, 16, 'woodDark');
    c.rect(11, 10, 10, 13, 'lanternYellow');
    c.rect(13, 5, 6, 4, 'seafoamGlaze');
    c.rect(14, 4, 4, 2, 'cream');
    c.rect(12, 12, 8, 3, 'glowPale');
    c.rect(13, 18, 6, 2, 'brothGold');
    c.rect(14, 15, 4, 1, 'seafoamGlaze');
  },
  pork(c) {
    c.ellipse(16, 16, 11, 10, 'chashuCrust');
    c.ellipse(15, 15, 9, 8, 'caramelFur');
    c.ellipse(15, 15, 6, 5, 'paperPink');
    c.rect(10, 11, 6, 2, 'cream');
    c.rect(18, 19, 5, 2, 'crimsonDeep');
    c.rect(12, 20, 4, 1, 'chashuCrust');
  },
  fish(c) {
    c.ellipse(16, 16, 11, 7, 'seafoamGlaze');
    c.bitmap(22, 11, ['#..', '###', '#..'], { '#': 'tealTile' });
    c.ellipse(10, 16, 4, 4, 'steamWhite');
    c.set(10, 16, 'ink');
    c.rect(12, 12, 8, 1, 'lavenderSleep');
    c.rect(13, 20, 7, 1, 'tealTile');
  },
  chili(c) {
    c.bitmap(10, 7, ['..##.', '.####', '#####', '.####', '..##.'], { '#': 'chiliRed' });
    c.rect(14, 12, 4, 12, 'crimsonDeep');
    c.rect(13, 5, 2, 3, 'bambooMid');
    c.rect(15, 18, 2, 5, 'chashuCrust');
    c.set(12, 9, 'glowPale');
  },
  menma(c) {
    for (let n = 0; n < 4; n++) {
      const y = 8 + n * 5;
      c.rect(7, y, 18, 4, 'woodDark');
      c.rect(8, y + 1, 16, 2, 'woodLight');
      c.rect(9, y + 1, 14, 1, 'parchment');
      c.rect(10, y + 3, 12, 1, 'woodUmber');
    }
  },
  corn(c) {
    for (let n = 0; n < 9; n++) {
      const x = 8 + (n % 3) * 8;
      const y = 8 + Math.floor(n / 3) * 7;
      c.ellipse(x, y, 4, 4, 'misoOrange');
      c.ellipse(x - 1, y - 1, 3, 2, 'brothGold');
      c.set(x - 1, y - 1, 'glowPale');
    }
  },
  yuzu(c) {
    c.ellipse(16, 16, 11, 11, 'lanternYellow');
    c.ellipse(16, 16, 9, 9, 'brothGold');
    c.ellipse(16, 16, 7, 7, 'glowPale');
    for (let n = 0; n < 8; n++) {
      const a = (n * Math.PI) / 4;
      c.set(16 + Math.round(Math.cos(a) * 8), 16 + Math.round(Math.sin(a) * 8), 'cream');
      c.set(16 + Math.round(Math.cos(a) * 4), 16 + Math.round(Math.sin(a) * 4), 'seafoamGlaze');
    }
    c.set(16, 16, 'parchment');
  },
  butter(c) {
    c.rect(6, 10, 20, 13, 'cream');
    c.rect(7, 11, 18, 11, 'parchment');
    c.rect(7, 11, 18, 2, 'steamWhite');
    c.rect(7, 20, 18, 2, 'warmIvory');
    c.rect(11, 9, 10, 3, 'cream');
    c.set(9, 13, 'glowPale');
  },
};

function plate(c) {
  c.ellipse(16, 24, 12, 6, 'parchment');
  c.rect(4, 18, 24, 6, 'warmIvory');
  c.rect(5, 19, 22, 1, 'cream');
  c.rect(5, 24, 22, 1, 'catGrey');
}

export const BOWL_IDS = Object.keys(BOWL);
export const TOPPING_IDS = Object.keys(TOPPINGS);
export const INGREDIENT_IDS = Object.keys(ING);
const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
if (
  !sameIds(BOWL_IDS, A2_BOWL_IDS) ||
  !sameIds(TOPPING_IDS, A2_TOPPING_IDS) ||
  !sameIds(INGREDIENT_IDS, A2_INGREDIENT_IDS)
)
  throw new Error('foodA2 id tables must match the manifest id tables in order');

export function foodA2Frames() {
  const out = [];
  for (const id of BOWL_IDS) {
    out.push({ key: `food/bowl_${id}_counter`, image: counterBowl(id) });
    out.push({ key: `food/bowl_${id}_table`, image: tableBowl(id) });
  }
  for (const id of TOPPING_IDS) {
    const c = new CanvasV2(48, 48);
    TOPPINGS[id](c);
    out.push({ key: `food/top_${id}`, image: rim(c).toImage() });
  }
  for (const id of INGREDIENT_IDS) {
    const c = new CanvasV2(32, 32);
    plate(c);
    ING[id](c);
    out.push({ key: `icon/ing_${id}`, image: rim(c).toImage() });
  }
  return out;
}
