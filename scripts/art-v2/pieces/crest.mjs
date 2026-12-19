// The 256x84 title crest: a parchment plaque with an ink rim, a cat head
// above a ramen bowl, side lanterns and a ruled title banner. Pure code-drawn.
import { CanvasV2 } from '../canvas.mjs';

function plaque(c) {
  c.rect(2, 2, 252, 80, 'ink');
  c.rect(4, 4, 248, 76, 'woodDark');
  c.rect(6, 6, 244, 72, 'parchment');
  c.rect(7, 7, 242, 1, 'warmIvory');
  c.rect(7, 7, 1, 70, 'warmIvory');
  c.rect(7, 77, 242, 1, 'woodUmber');
  c.rect(248, 7, 1, 70, 'woodUmber');
  // Corner studs
  for (const [x, y] of [
    [10, 10],
    [244, 10],
    [10, 72],
    [244, 72],
  ]) {
    c.rect(x - 1, y - 1, 3, 3, 'brothGold');
    c.set(x - 1, y - 1, 'glowPale');
  }
}

function cat(c) {
  const x = 128;
  // Ears
  c.bitmap(x - 17, 13, ['##......##', '###....###', '##########'], { '#': 'ink' });
  c.bitmap(x - 14, 16, ['##....##', '########'], { '#': 'caramelFur' });
  // Head
  c.ellipse(x, 34, 18, 15, 'ink');
  c.ellipse(x, 34, 16, 13, 'caramelFur');
  c.ellipse(x - 4, 30, 11, 8, 'chashuCrust');
  c.rect(x - 10, 39, 20, 3, 'warmIvory');
  // Eyes and nose
  c.rect(x - 9, 31, 3, 4, 'ink');
  c.rect(x + 6, 31, 3, 4, 'ink');
  c.set(x - 8, 32, 'glowPale');
  c.set(x + 7, 32, 'glowPale');
  c.rect(x - 1, 38, 2, 2, 'plumRose');
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) c.set(x + sx * (4 + i), 38 - (i % 2), 'charcoalFur');
    for (let i = 0; i < 5; i++) c.set(x + sx * (3 + i), 41, 'cream');
  }
}

function bowl(c) {
  const x = 128;
  c.rect(x - 34, 52, 68, 3, 'ink');
  c.ellipse(x, 53, 33, 5, 'woodDark');
  c.ellipse(x, 52, 30, 4, 'shoyuDark');
  c.ellipse(x, 52, 26, 3, 'misoOrange');
  c.rect(x - 30, 55, 60, 13, 'ink');
  c.rect(x - 28, 56, 56, 11, 'tealTile');
  for (let i = 0; i < 6; i++) c.rect(x - 26 + i * 9, 59, 5, 2, 'seafoamGlaze');
  c.rect(x - 32, 68, 64, 3, 'woodDark');
  c.rect(x - 28, 69, 56, 1, 'brothGold');
  // Steam curls
  for (const [sx, sy] of [
    [x - 18, 46],
    [x, 44],
    [x + 18, 46],
  ]) {
    c.rect(sx, sy, 2, 5, 'steamWhite');
    c.set(sx + 1, sy - 2, 'steamWhite');
    c.set(sx, sy - 3, 'pebbleLight');
  }
}

function lantern(c, x) {
  c.rect(x - 1, 18, 2, 4, 'woodDark');
  c.rect(x - 8, 22, 16, 24, 'ink');
  c.rect(x - 6, 24, 12, 20, 'crimsonDeep');
  c.rect(x - 4, 26, 8, 16, 'chashuCrust');
  c.rect(x - 2, 28, 4, 12, 'glowPale');
  c.rect(x - 9, 21, 18, 2, 'woodDark');
  c.rect(x - 8, 46, 16, 2, 'woodDark');
  c.rect(x - 5, 48, 10, 2, 'brothGold');
}

function banner(c) {
  c.rect(20, 72, 216, 5, 'ink');
  c.rect(22, 73, 212, 3, 'woodUmber');
  c.rect(24, 74, 208, 1, 'brothGold');
  for (let x = 26; x < 230; x += 16) c.set(x, 74, 'lanternYellow');
}

export function crestFrames() {
  const c = new CanvasV2(256, 84);
  plaque(c);
  lantern(c, 46);
  lantern(c, 210);
  cat(c);
  bowl(c);
  banner(c);
  return [{ key: 'ui/crest_title', image: c.toImage() }];
}
