// NN-A2.4: 12 counter-shelf keepsakes. Each is a tiny 16x16 trophy with its
// own silhouette and palette, mapped 1:1 to the ♥4 regulars in 01-game-design.
import { CanvasV2 } from '../canvas.mjs';
import { A2_KEEPSAKE_IDS } from '../manifestA2.mjs';

function rim(c) {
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

// Every trophy sits on the same little wooden plinth so the shelf reads as a set.
function plinth(c) {
  c.rect(3, 13, 10, 2, 'woodDark');
  c.rect(4, 13, 8, 1, 'woodLight');
}

const MAKERS = {
  bell(c) {
    c.ellipse(8, 9, 5, 4, 'brothGold');
    c.rect(4, 9, 8, 3, 'brothGold');
    c.ellipse(8, 12, 4, 2, 'lanternYellow');
    c.set(8, 5, 'woodDark');
    c.set(8, 6, 'woodLight');
    c.rect(6, 8, 3, 1, 'glowPale');
    c.set(8, 12, 'woodDark');
  },
  flour_scoop(c) {
    c.ellipse(8, 8, 4, 4, 'pebbleLight');
    c.ellipse(8, 8, 3, 3, 'cream');
    c.rect(7, 2, 2, 5, 'woodMid');
    c.set(7, 5, 'woodLight');
  },
  whistle(c) {
    c.rect(3, 7, 9, 4, 'caramelFur');
    c.rect(5, 8, 6, 2, 'brothGold');
    c.ellipse(3, 9, 2, 2, 'chashuCrust');
    c.set(10, 8, 'glowPale');
    c.rect(7, 5, 2, 2, 'woodLight');
  },
  petal_jar(c) {
    c.rect(4, 5, 8, 8, 'seafoamGlaze');
    c.rect(5, 6, 6, 6, 'lavenderSleep');
    c.rect(3, 3, 10, 2, 'woodDark');
    c.rect(5, 3, 6, 1, 'woodLight');
    c.set(7, 8, 'sakura');
    c.set(9, 10, 'blossomPale');
    c.rect(6, 7, 2, 1, 'blossomPale');
  },
  sketchbook(c) {
    c.rect(3, 4, 10, 9, 'charcoalFur');
    c.rect(4, 5, 8, 7, 'parchment');
    c.rect(7, 4, 1, 9, 'woodDark');
    c.set(5, 7, 'slate');
    c.set(10, 9, 'slate');
    c.rect(5, 10, 2, 1, 'brothGold');
  },
  chopstick_rest(c) {
    c.rect(2, 10, 12, 3, 'woodDark');
    c.rect(3, 10, 10, 1, 'woodLight');
    c.rect(4, 6, 2, 4, 'cream');
    c.rect(7, 5, 2, 5, 'cream');
    c.rect(10, 7, 2, 3, 'cream');
    c.set(4, 6, 'brothGold');
    c.set(10, 7, 'brothGold');
  },
  origami_lantern(c) {
    c.bitmap(3, 3, ['..##..', '.####.', '######', '.####.', '..##..'], {
      '#': 'crimsonDeep',
    });
    c.rect(6, 5, 4, 3, 'lanternYellow');
    c.set(8, 6, 'glowPale');
    c.rect(7, 9, 2, 4, 'woodDark');
  },
  tea_whisk(c) {
    c.rect(7, 2, 2, 4, 'bambooMid');
    c.rect(4, 5, 8, 2, 'sproutLight');
    for (const x of [4, 6, 8, 10]) {
      c.rect(x, 7, 1, 5, 'cream');
      c.rect(x + 1, 7, 1, 3, 'sproutLight');
    }
    c.rect(4, 11, 8, 1, 'bambooMid');
    c.set(8, 3, 'warmIvory');
  },
  bookmark(c) {
    c.rect(5, 2, 6, 11, 'parchment');
    c.rect(6, 3, 4, 8, 'crimsonDeep');
    c.rect(6, 3, 1, 8, 'chashuCrust');
    c.bitmap(7, 12, ['##', '.#', '##'], { '#': 'brothGold' });
    c.set(9, 5, 'glowPale');
  },
  coaster(c) {
    c.ellipse(8, 9, 6, 4, 'tealTile');
    c.ellipse(8, 9, 4, 3, 'seafoamGlaze');
    c.ellipse(8, 9, 2, 1, 'cream');
    c.rect(6, 5, 4, 1, 'norenIndigo');
  },
  omamori(c) {
    c.rect(4, 4, 8, 9, 'crimsonDeep');
    c.rect(5, 5, 6, 7, 'chashuCrust');
    c.rect(6, 2, 4, 2, 'brothGold');
    c.set(8, 8, 'brothGold');
    c.rect(7, 8, 2, 2, 'brothGold');
    c.rect(7, 6, 2, 1, 'cream');
  },
  yarn_ball(c) {
    c.ellipse(8, 9, 5, 5, 'chiliRed');
    c.ellipse(7, 8, 3, 3, 'crimsonDeep');
    c.bitmap(5, 7, ['##.', '.##', '..#'], { '#': 'chashuCrust' });
    c.set(10, 11, 'brothGold');
  },
};

export const KEEPSAKE_IDS = Object.keys(MAKERS);
if (
  KEEPSAKE_IDS.length !== A2_KEEPSAKE_IDS.length ||
  KEEPSAKE_IDS.some((id, i) => id !== A2_KEEPSAKE_IDS[i])
)
  throw new Error('KEEPSAKE_IDS must match A2_KEEPSAKE_IDS in order');

export function keepsakeFrames() {
  return Object.entries(MAKERS).map(([id, paint]) => {
    const c = new CanvasV2(16, 16);
    plinth(c);
    paint(c);
    return { key: `icon/keepsake_${id}`, image: rim(c).toImage() };
  });
}
