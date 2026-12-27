// NN-A2.4: 14 remaining UI icons, 2 nine-slices and 3 wax stamps.
// Trait badges use distinct silhouettes (not just hue) for colourblind safety.
import { CanvasV2 } from '../canvas.mjs';
import { A2_ICON_IDS, A2_SLICE_IDS, A2_STAMP_IDS } from '../manifestA2.mjs';

const PLATE = (c) => {
  c.rect(0, 0, 24, 24, 'ink');
  c.rect(1, 1, 22, 22, 'cream');
  c.rect(2, 2, 20, 1, 'parchment');
  c.rect(2, 2, 1, 20, 'parchment');
  c.rect(2, 21, 20, 1, 'warmIvory');
  c.rect(21, 2, 1, 20, 'warmIvory');
};

const FACES = {
  hammer(c) {
    c.rect(9, 9, 4, 12, 'woodDark');
    c.rect(7, 4, 10, 6, 'stone');
    c.rect(8, 5, 8, 2, 'pebbleLight');
    c.rect(11, 18, 2, 2, 'woodLight');
  },
  padlock(c) {
    c.rect(6, 11, 12, 9, 'woodDark');
    c.rect(7, 12, 10, 7, 'brothGold');
    c.rect(8, 5, 8, 7, 'ink');
    c.rect(9, 6, 6, 5, 'woodDark');
    c.ellipse(12, 15, 2, 2, 'woodDark');
    c.rect(11, 15, 2, 3, 'woodDark');
    c.set(8, 12, 'glowPale');
  },
  gift_box(c) {
    c.rect(5, 10, 14, 10, 'crimsonDeep');
    c.rect(6, 11, 12, 8, 'chashuCrust');
    c.rect(11, 10, 2, 10, 'brothGold');
    c.rect(5, 13, 14, 2, 'brothGold');
    c.ellipse(9, 7, 3, 3, 'sakura');
    c.ellipse(15, 7, 3, 3, 'sakura');
    c.rect(10, 6, 4, 2, 'glowPale');
  },
  rain(c) {
    c.ellipse(12, 8, 7, 4, 'slate');
    c.ellipse(8, 8, 4, 3, 'pebbleLight');
    c.rect(5, 9, 14, 2, 'slate');
    for (const [x, y] of [
      [8, 13],
      [12, 15],
      [16, 13],
      [10, 18],
      [15, 19],
    ])
      c.rect(x, y, 2, 3, 'duskPeriwinkle');
    c.rect(6, 20, 12, 1, 'seafoamGlaze');
  },
  sakura_wind(c) {
    for (const [x, y] of [
      [8, 8],
      [15, 12],
      [9, 17],
    ]) {
      c.ellipse(x, y, 3, 3, 'sakura');
      c.set(x, y, 'blossomPale');
    }
    c.rect(4, 12, 8, 1, 'seafoamGlaze');
    c.rect(11, 18, 8, 1, 'seafoamGlaze');
    c.rect(14, 6, 6, 1, 'seafoamGlaze');
  },
  lantern_fest(c) {
    c.rect(6, 6, 12, 12, 'crimsonDeep');
    c.rect(7, 7, 10, 10, 'chashuCrust');
    c.rect(9, 9, 6, 6, 'glowPale');
    c.rect(5, 4, 14, 2, 'woodDark');
    c.rect(7, 18, 10, 2, 'woodDark');
    c.rect(11, 20, 2, 3, 'brothGold');
    c.set(12, 12, 'lanternYellow');
  },
  // Trait badges: six distinct SHAPES for colourblind-safe recognition.
  trait_easygoing(c) {
    c.ellipse(12, 14, 8, 6, 'bambooMid');
    c.ellipse(12, 12, 6, 5, 'sproutLight');
    c.rect(12, 7, 1, 12, 'mossDeep');
    c.bitmap(6, 11, ['###', '.##', '..#'], { '#': 'mossDeep' });
  },
  trait_picky(c) {
    c.ellipse(12, 12, 9, 9, 'norenIndigo');
    c.ellipse(12, 12, 7, 7, 'parchment');
    c.ellipse(9, 11, 4, 4, 'nightBlue');
    c.rect(12, 10, 6, 1, 'nightBlue');
    c.set(12, 10, 'brothGold');
    c.set(10, 10, 'glowPale');
  },
  trait_impatient(c) {
    c.bitmap(
      6,
      5,
      ['########', '.######.', '..####..', '...##...', '..####..', '.######.', '########'],
      {
        '#': 'chashuCrust',
      },
    );
    c.bitmap(8, 8, ['####', '.##.', '..#.', '.##.', '####'], { '#': 'crimsonDeep' });
    c.set(12, 11, 'glowPale');
  },
  trait_generous(c) {
    // Two overlapping hearts on staggered rows, clearly readable as a pair.
    const heart = (x, y, outer, inner) => {
      c.ellipse(x - 3, y - 2, 3, 3, outer);
      c.ellipse(x + 3, y - 2, 3, 3, outer);
      c.bitmap(x - 5, y, ['##########', '.########', '..######', '...####', '....##'], {
        '#': outer,
      });
      c.ellipse(x - 3, y - 2, 1, 1, inner);
      c.ellipse(x + 3, y - 2, 1, 1, inner);
    };
    heart(9, 13, 'rosewood', 'blossomPale');
    heart(15, 16, 'crimsonDeep', 'glowPale');
  },
  trait_nightowl(c) {
    // Hollow crescent: a filled disc with an offset bite, not a solid circle.
    c.ellipse(12, 12, 9, 9, 'duskPeriwinkle');
    c.ellipse(12, 12, 7, 7, 'nightDeep');
    c.ellipse(15, 10, 7, 7, 'duskPeriwinkle');
    c.ellipse(16, 9, 6, 6, 'nightDeep');
    c.bitmap(7, 7, ['##.', '#..', '...'], { '#': 'steamWhite' });
    c.set(9, 16, 'lavenderSleep');
  },
  trait_spicelover(c) {
    // A whole curved chili with a detached stem: tapered body + hooked stalk.
    c.bitmap(7, 7, ['..##.', '.####', '#####', '.####', '..###', '...##', '....#'], {
      '#': 'chiliRed',
    });
    c.bitmap(6, 5, ['..##', '.##.', '##..'], { '#': 'bambooMid' });
    c.set(10, 12, 'glowPale');
    c.set(13, 16, 'crimsonDeep');
  },
  pip_on(c) {
    c.ellipse(12, 12, 8, 8, 'bambooMid');
    c.ellipse(12, 12, 6, 6, 'sproutLight');
    c.bitmap(8, 11, ['..###', '.###.', '####.'], { '#': 'mossDeep' });
    c.rect(12, 12, 5, 2, 'mossDeep');
    c.set(8, 8, 'cream');
  },
  pip_off(c) {
    c.ellipse(12, 12, 8, 8, 'slate');
    c.ellipse(12, 12, 6, 6, 'stone');
    c.rect(9, 11, 6, 2, 'charcoalFur');
    c.set(9, 8, 'pebbleLight');
  },
};

const SLICES = [
  ['ui/btn_wood', 24, 24, 8, 'woodUmber', 'woodDark', 'caramelFur', 'shoyuDark'],
  ['ui/slot_dish', 24, 24, 8, 'seafoamGlaze', 'woodDark', 'cream', 'tealTile'],
];

function slice([key, w, h, i, fill, edge, shine, accent]) {
  const c = new CanvasV2(w, h);
  c.rect(0, 0, w, h, fill);
  c.rect(0, 0, w, 1, edge);
  c.rect(0, h - 1, w, 1, edge);
  c.rect(0, 0, 1, h, edge);
  c.rect(w - 1, 0, 1, h, edge);
  c.rect(1, 1, w - 2, 1, shine);
  c.rect(1, 1, 1, h - 2, shine);
  c.rect(1, h - 2, w - 2, 1, accent);
  c.rect(w - 2, 1, 1, h - 2, accent);
  for (const [x, y] of [
    [i - 2, 2],
    [w - i + 1, 2],
    [i - 2, h - 3],
    [w - i + 1, h - 3],
  ]) {
    c.set(x, y, edge);
    c.set(x, y - 1, shine);
  }
  for (let x = i; x < w - i; x++) c.set(x, h - i + 1, accent);
  for (let y = i; y < h - i; y++) c.set(w - i + 1, y, accent);
  return { key, image: c.toImage() };
}

const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  N: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  5: ['#####', '#....', '#....', '####.', '....#', '....#', '####.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

const STAMPS = [
  ['ui/stamp_new_regular', 'bambooMid', 'mossDeep', 'NEW REG'],
  ['ui/stamp_five_star', 'brothGold', 'woodDark', '5 STAR'],
  ['ui/stamp_festival', 'crimsonDeep', 'chashuCrust', 'FESTIVAL'],
];

function stamp([key, edge, face, text]) {
  const c = new CanvasV2(72, 36);
  // Scallops stay fully inside the 36px frame: centres 5/31, radius 3.
  c.ellipse(36, 18, 33, 14, edge);
  for (const x of [8, 20, 36, 52, 64]) c.ellipse(x, 5, 5, 3, edge);
  for (const x of [8, 20, 36, 52, 64]) c.ellipse(x, 31, 5, 3, edge);
  c.ellipse(36, 18, 29, 11, face);
  c.ellipse(35, 17, 26, 10, edge);
  c.ellipse(35, 17, 24, 9, face);
  for (let x = 12; x < 34; x++) c.set(x, 8 - Math.floor(Math.abs(x - 22) / 8), 'blossomPale');
  // 6px advance per glyph; centre the word inside the 72px seal.
  let cursor = Math.floor((72 - text.length * 6) / 2);
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`Stamp glyph missing for ${ch}`);
    glyph.forEach((row, dy) =>
      [...row].forEach((bit, dx) => {
        if (bit === '#') c.set(cursor + dx, 15 + dy, 'cream');
      }),
    );
    cursor += 6;
  }
  c.rect(16, 27, 40, 1, edge);
  c.set(9, 16, 'glowPale');
  return { key, image: c.toImage() };
}

export const ICON_IDS = Object.keys(FACES);
export const SLICE_IDS = SLICES.map(([key]) => key.slice('ui/'.length));
export const STAMP_IDS = STAMPS.map(([key]) => key.slice('ui/stamp_'.length));
const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
if (
  !sameIds(ICON_IDS, A2_ICON_IDS) ||
  !sameIds(SLICE_IDS, A2_SLICE_IDS) ||
  !sameIds(STAMP_IDS, A2_STAMP_IDS)
)
  throw new Error('uiA2 id tables must match the manifest id tables in order');

export function uiA2Frames() {
  return [
    ...Object.entries(FACES).map(([id, paint]) => {
      const c = new CanvasV2(24, 24);
      PLATE(c);
      paint(c);
      return { key: `icon/${id}`, image: c.toImage() };
    }),
    ...SLICES.map(slice),
    ...STAMPS.map(stamp),
  ];
}
