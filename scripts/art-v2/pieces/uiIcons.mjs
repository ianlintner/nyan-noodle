// Eighteen 24x24 UI glyphs. Every icon sits on an ink-rimmed plate so the
// art-v2 outline lint passes on all four frame edges; the face is drawn with
// paletteV2 tokens only, upper-left key light, no anti-aliasing.
import { CanvasV2 } from '../canvas.mjs';

const IDS = [
  'coin',
  'star',
  'heart',
  'clock',
  'flame',
  'flow_ember',
  'gear',
  'fullscreen',
  'sound_on',
  'sound_off',
  'check',
  'cross',
  'plus',
  'minus',
  'book_album',
  'blueprint',
  'register',
  'door_noren',
  'sun',
];

function plate(c) {
  c.rect(0, 0, 24, 24, 'ink');
  c.rect(1, 1, 22, 22, 'cream');
  c.rect(2, 2, 20, 1, 'parchment');
  c.rect(2, 2, 1, 20, 'parchment');
  c.rect(2, 21, 20, 1, 'warmIvory');
  c.rect(21, 2, 1, 20, 'warmIvory');
}

const FACE = {
  coin(c) {
    c.ellipse(12, 12, 8, 8, 'woodDark');
    c.ellipse(12, 12, 6, 6, 'brothGold');
    c.ellipse(11, 11, 4, 4, 'lanternYellow');
    c.rect(11, 8, 2, 8, 'woodDark');
    c.rect(9, 11, 6, 2, 'woodDark');
    c.set(9, 9, 'glowPale');
  },
  star(c) {
    c.bitmap(
      3,
      3,
      [
        '....##....',
        '....##....',
        '##########',
        '.########.',
        '..######..',
        '..######..',
        '.##....##.',
        '##......##',
      ],
      { '#': 'brothGold' },
    );
    c.rect(10, 5, 2, 8, 'lanternYellow');
    c.rect(9, 9, 6, 2, 'lanternYellow');
    c.set(10, 4, 'glowPale');
  },
  heart(c) {
    c.ellipse(8, 10, 5, 5, 'crimsonDeep');
    c.ellipse(16, 10, 5, 5, 'crimsonDeep');
    c.rect(8, 10, 8, 6, 'crimsonDeep');
    c.bitmap(9, 15, ['######', '.####.', '..##..'], { '#': 'crimsonDeep' });
    c.ellipse(8, 9, 2, 2, 'rosewood');
    c.rect(6, 8, 2, 2, 'blossomPale');
  },
  clock(c) {
    c.ellipse(12, 12, 8, 8, 'woodDark');
    c.ellipse(12, 12, 6, 6, 'parchment');
    for (const [x, y] of [
      [12, 6],
      [12, 17],
      [6, 12],
      [17, 12],
    ])
      c.set(x, y, 'ink');
    c.rect(11, 8, 2, 5, 'ink');
    c.rect(12, 12, 4, 2, 'ink');
    c.set(12, 12, 'brothGold');
  },
  flame(c) {
    c.ellipse(12, 16, 7, 5, 'chashuCrust');
    c.ellipse(12, 14, 5, 6, 'misoOrange');
    c.ellipse(12, 13, 3, 5, 'brothGold');
    c.ellipse(12, 15, 2, 3, 'glowPale');
    c.set(14, 7, 'lanternYellow');
    c.set(10, 6, 'woodDark');
  },
  flow_ember(c) {
    c.rect(5, 10, 14, 7, 'woodDark');
    c.rect(6, 11, 12, 5, 'shoyuDark');
    c.rect(7, 12, 10, 3, 'misoOrange');
    c.ellipse(16, 8, 3, 4, 'brothGold');
    c.ellipse(16, 8, 2, 2, 'glowPale');
    c.rect(9, 5, 2, 5, 'lanternYellow');
    c.set(4, 15, 'pebbleLight');
  },
  gear(c) {
    c.rect(4, 10, 16, 4, 'woodDark');
    c.rect(10, 4, 4, 16, 'woodDark');
    c.ellipse(12, 12, 6, 6, 'woodDark');
    c.ellipse(12, 12, 4, 4, 'pebbleLight');
    c.ellipse(12, 12, 2, 2, 'cream');
    c.set(8, 8, 'shadowSlate');
    c.set(15, 15, 'shadowSlate');
  },
  fullscreen(c) {
    for (const [x, y, dx, dy] of [
      [3, 3, 1, 1],
      [20, 3, -1, 1],
      [3, 20, 1, -1],
      [20, 20, -1, -1],
    ]) {
      c.rect(x, y, 4 * dx, 1, 'ink');
      c.rect(x, y, 1, 4 * dy, 'ink');
      c.rect(x + dx, y + dy, 3 * dx, 1, 'tealTile');
      c.rect(x + dx, y + dy, 1, 3 * dy, 'tealTile');
    }
  },
  sound_on(c) {
    c.bitmap(4, 9, ['#....', '##...', '###..', '###..', '##...', '#....'], { '#': 'woodDark' });
    c.rect(12, 11, 2, 2, 'brothGold');
    for (let r = 2; r <= 6; r += 2)
      for (let y = 12 - r; y <= 12 + r; y++) {
        c.set(14 + r, y, 'tealTile');
        c.set(15 + r, y, 'seafoamGlaze');
      }
  },
  sound_off(c) {
    c.bitmap(4, 9, ['#....', '##...', '###..', '###..', '##...', '#....'], { '#': 'woodDark' });
    c.rect(13, 7, 2, 10, 'crimsonDeep');
    c.rect(16, 10, 2, 4, 'crimsonDeep');
    c.rect(19, 11, 2, 2, 'crimsonDeep');
  },
  check(c) {
    c.ellipse(12, 12, 8, 8, 'bambooMid');
    c.ellipse(12, 12, 6, 6, 'sproutLight');
    c.bitmap(7, 9, ['..##', '.##.', '##..', '#...'], { '#': 'mossDeep' });
    c.bitmap(12, 12, ['..##', '.##.', '##..'], { '#': 'mossDeep' });
    c.set(8, 7, 'cream');
  },
  cross(c) {
    c.ellipse(12, 12, 8, 8, 'crimsonDeep');
    c.ellipse(12, 12, 6, 6, 'chashuCrust');
    for (let i = 0; i < 8; i++) {
      c.set(9 + i, 9 + i, 'cream');
      c.set(16 - i, 9 + i, 'cream');
    }
    c.set(8, 8, 'rosewood');
  },
  plus(c) {
    c.ellipse(12, 12, 8, 8, 'tealTile');
    c.ellipse(12, 12, 6, 6, 'seafoamGlaze');
    c.rect(11, 7, 2, 10, 'cream');
    c.rect(7, 11, 10, 2, 'cream');
    c.set(9, 9, 'glowPale');
  },
  minus(c) {
    c.ellipse(12, 12, 8, 8, 'tealTile');
    c.ellipse(12, 12, 6, 6, 'seafoamGlaze');
    c.rect(7, 11, 10, 2, 'cream');
    c.set(9, 9, 'glowPale');
  },
  book_album(c) {
    c.rect(5, 5, 14, 14, 'woodUmber');
    c.rect(6, 6, 12, 12, 'parchment');
    c.rect(11, 6, 1, 12, 'woodDark');
    c.rect(7, 8, 3, 1, 'woodDark');
    c.rect(13, 8, 3, 1, 'woodDark');
    c.rect(7, 12, 3, 1, 'woodDark');
    c.rect(13, 12, 3, 1, 'woodDark');
    c.rect(8, 16, 3, 1, 'brothGold');
  },
  blueprint(c) {
    c.rect(4, 5, 16, 14, 'woodDark');
    c.rect(5, 6, 14, 12, 'duskPeriwinkle');
    c.rect(6, 7, 12, 10, 'nightDeep');
    for (let x = 8; x < 18; x += 3) c.rect(x, 8, 1, 8, 'lavenderSleep');
    for (let y = 9; y < 17; y += 3) c.rect(7, y, 10, 1, 'lavenderSleep');
    c.rect(7, 7, 4, 1, 'seafoamGlaze');
    c.rect(7, 7, 1, 3, 'seafoamGlaze');
  },
  register(c) {
    c.rect(4, 5, 16, 11, 'woodDark');
    c.rect(5, 6, 14, 7, 'woodUmber');
    c.rect(6, 7, 8, 4, 'nightDeep');
    c.rect(7, 8, 6, 2, 'seafoamGlaze');
    for (const x of [6, 9, 12, 15]) c.rect(x, 14, 2, 2, 'cream');
    c.rect(4, 16, 16, 2, 'caramelFur');
    c.set(6, 6, 'brothGold');
  },
  door_noren(c) {
    c.rect(3, 4, 18, 3, 'woodDark');
    c.rect(4, 5, 16, 1, 'caramelFur');
    for (let x = 5; x < 19; x += 5) {
      c.rect(x, 7, 4, 12, 'crimsonDeep');
      c.rect(x + 1, 8, 2, 8, 'chashuCrust');
      c.set(x + 2, 15, 'brothGold');
    }
    c.rect(4, 7, 1, 12, 'woodDark');
    c.rect(19, 7, 1, 12, 'woodDark');
  },
  sun(c) {
    c.ellipse(12, 12, 6, 6, 'brothGold');
    c.ellipse(11, 11, 4, 4, 'lanternYellow');
    for (const [x, y] of [
      [12, 4],
      [12, 19],
      [4, 12],
      [19, 12],
      [6, 6],
      [18, 6],
      [6, 18],
      [18, 18],
    ]) {
      c.rect(x - 1, y - 1, 2, 2, 'glowPale');
    }
  },
};

function icon(id) {
  const c = new CanvasV2(24, 24);
  plate(c);
  FACE[id](c);
  return c.toImage();
}

export function uiIconFrames() {
  return IDS.map((id) => ({ key: `icon/${id}`, image: icon(id) }));
}
