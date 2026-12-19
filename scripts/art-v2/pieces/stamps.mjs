// Three 72x36 wax stamps. The rim is a scalloped ink silhouette; the face
// carries a short stamped legend drawn from 3x5 bitmap glyphs in paletteV2.
import { CanvasV2 } from '../canvas.mjs';

const STAMPS = [
  ['ui/stamp_purrfect', 'crimsonDeep', 'chashuCrust', 'PURR FECT'],
  ['ui/stamp_sold_out', 'woodUmber', 'woodDark', 'SOLD OUT'],
  ['ui/stamp_goal_met', 'mossDeep', 'bambooMid', 'GOAL MET'],
];

const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

function legendGlyph(c, x, y, rows, token) {
  rows.forEach((row, dy) =>
    [...row].forEach((ch, dx) => {
      if (ch === '#') c.set(x + dx, y + dy, token);
    }),
  );
}

function label(c, text, x, y, token) {
  let cursor = x;
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`Stamp glyph missing for ${ch}`);
    legendGlyph(c, cursor, y, glyph, token);
    cursor += 6;
  }
}

function stamp(key, edge, face, text) {
  const c = new CanvasV2(72, 36);
  // Scalloped silhouette: a rounded centre plus small lobes around the rim.
  c.ellipse(36, 18, 33, 15, edge);
  for (const x of [8, 20, 36, 52, 64]) c.ellipse(x, 3, 5, 4, edge);
  for (const x of [8, 20, 36, 52, 64]) c.ellipse(x, 33, 5, 4, edge);
  c.ellipse(36, 18, 29, 12, face);
  c.ellipse(35, 17, 26, 10, edge);
  c.ellipse(35, 17, 24, 9, face);
  // Key light on the upper-left of the bevel.
  for (let x = 12; x < 34; x++) c.set(x, 8 - Math.floor(Math.abs(x - 22) / 8), 'blossomPale');
  label(c, text, 8, 15, 'cream');
  c.rect(16, 27, 40, 1, edge);
  c.set(9, 16, 'glowPale');
  return { key, image: c.toImage() };
}

export function stampFrames() {
  return STAMPS.map(([key, edge, face, text]) => stamp(key, edge, face, text));
}
