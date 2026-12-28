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

// Spiral stroke shared by the three hero toppings. A per-pixel distance test
// against an Archimedean spiral guarantees a connected 1px ribbon (no gaps),
// unlike stepping along the curve in coarse angular increments. Only the
// largest 8-connected component is kept so the stroke never sheds specks.
function spiralStroke({ w, h, cx, cy, r0 = 0.5, k = 0.9, rMax, thick = 1.9 }) {
  const pts = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      if (r > rMax) continue;
      const th = Math.atan2(dy, dx);
      const m = Math.round(((r - r0) / k - th) / (2 * Math.PI));
      const target = r0 + k * (th + 2 * Math.PI * m);
      if (Math.abs(r - target) <= thick / 2) pts.push([x, y]);
    }
  const set = new Set(pts.map(([x, y]) => `${x},${y}`));
  const seen = new Set();
  let best = [];
  for (const [x, y] of pts) {
    const start = `${x},${y}`;
    if (seen.has(start)) continue;
    seen.add(start);
    const q = [[x, y]];
    const comp = [];
    while (q.length) {
      const [ax, ay] = q.pop();
      comp.push([ax, ay]);
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const nk = `${ax + ox},${ay + oy}`;
        if (set.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          q.push([ax + ox, ay + oy]);
        }
      }
    }
    if (comp.length > best.length) best = comp;
  }
  return best;
}

const TOPPINGS = {
  chili(c) {
    c.ellipse(24, 25, 17, 16, 'crimsonDeep');
    c.ellipse(23, 24, 14, 13, 'chashuCrust');
    c.ellipse(22, 23, 11, 10, 'chiliRed');
    // Spiral rayu oil: one connected ribbon winding out to the rim, plus a
    // short gold highlight arc laid over it that never disconnects the orange.
    const spiral = spiralStroke({ w: 48, h: 48, cx: 22, cy: 23, rMax: 11, k: 0.82, thick: 2 });
    const onSpiral = new Set(spiral.map(([x, y]) => `${x},${y}`));
    for (const [x, y] of spiral) c.set(x, y, 'misoOrange');
    // Gold highlight on the oil base, kept clear of the ribbon so the orange
    // spiral stays one unbroken component.
    for (const [x, y] of [
      [16, 20],
      [28, 18],
      [30, 27],
      [18, 30],
    ])
      if (!spiral.some(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) <= 1))
        c.set(x, y, 'brothGold');
    // Shredded chili threads scattered among the oil, never across the ribbon.
    for (const [x, y, dx] of [
      [13, 14, 1],
      [30, 17, -1],
      [18, 33, 1],
      [33, 31, -1],
    ]) {
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 2; j++)
          if (!onSpiral.has(`${x + i},${y + j}`))
            c.set(x + i, y + j, j === 0 ? 'crimsonDeep' : 'chashuCrust');
      c.set(x + (dx > 0 ? 4 : 0), y + 1, 'chashuCrust');
    }
    c.set(18, 18, 'glowPale');
  },
  yuzu(c) {
    // A single curled peel twist: a pale pith disc with one connected
    // lanternYellow peel ribbon spiralling to the centre.
    c.ellipse(24, 24, 16, 14, 'glowPale');
    c.ellipse(24, 24, 13, 11, 'cream');
    c.ellipse(24, 24, 10, 8, 'brothGold');
    const spiral = spiralStroke({ w: 48, h: 48, cx: 24, cy: 24, rMax: 12, k: 0.95, thick: 2.6 });
    for (const [x, y] of spiral) c.set(x, y, 'lanternYellow');
    c.set(24, 24, 'seafoamGlaze');
  },
  naruto(c) {
    c.ellipse(24, 24, 18, 17, 'cream');
    c.ellipse(24, 24, 15, 14, 'steamWhite');
    c.ellipse(24, 24, 12, 11, 'catWhite');
    // One connected pink spiral winding outward from the centre.
    const spiral = spiralStroke({ w: 48, h: 48, cx: 24, cy: 24, rMax: 11, k: 0.85, thick: 2 });
    for (const [x, y] of spiral) c.set(x, y, 'sakura');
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
    c.bitmap(10, 8, ['..##.', '.####', '#####', '.####', '..##.'], { '#': 'chiliRed' });
    c.rect(14, 13, 4, 12, 'crimsonDeep');
    c.rect(13, 4, 3, 5, 'bambooMid');
    c.rect(15, 19, 2, 5, 'chashuCrust');
    c.set(12, 10, 'glowPale');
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
