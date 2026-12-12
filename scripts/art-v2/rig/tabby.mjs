// Code-drawn tabby cat: layered back-to-front, then an ink outline around the silhouette.
// Layers: tail, body, pattern, head, ears, expression, accessory.
import { CanvasV2 } from '../canvas.mjs';

const K = {
  o: 'tabbyOrange',
  l: 'brothGold',
  s: 'misoOrange',
  p: 'woodMid',
  b: 'parchment',
  e: 'paperPink',
  i: 'ink',
  n: 'sakura',
  c: 'cream',
  f: 'charcoalFur',
  g: 'crimsonDeep',
};

const W = 32;
const H = 48;

function blank() {
  return new CanvasV2(W, H);
}

function tail(c, anim, frame) {
  // Tail to the cat's right; sways with the walk cycle, curls up for slurp.
  if (anim === 'slurp') {
    c.bitmap(23, 27, ['.pp.', 'pssP', '.pp.'], { p: 'misoOrange', s: 'tabbyOrange', P: 'woodMid' });
    return;
  }
  const sway = anim === 'walk' ? [0, 1, 2, 1, 0, -1][frame] : [0, 1, 0, -1][frame];
  c.rect(22 + sway, 29, 3, 10, 'tabbyOrange');
  c.rect(21 + sway, 26, 2, 4, 'tabbyOrange');
  c.rect(22 + sway, 25, 2, 2, 'woodMid');
  c.rect(24 + sway, 37, 1, 2, 'misoOrange');
}

function body(c, anim, frame) {
  const bob =
    anim === 'idle' ? [0, 1, 0, 1][frame] : anim === 'walk' ? [0, 1, 0, 1, 0, 1][frame] : 0;
  if (anim === 'slurp') {
    // Seated: haunches and tucked paws, facing down.
    c.ellipse(16, 36, 9, 7, 'tabbyOrange');
    c.rect(11, 39, 10, 3, 'misoOrange');
    c.rect(12, 40, 3, 2, 'parchment');
    c.rect(18, 40, 3, 2, 'parchment');
    return;
  }
  const top = 20 + bob;
  // Legs first (behind torso). Walk lifts alternate paws.
  const lift = anim === 'walk' ? [0, 1, 2, 1, 0, 1][frame] : 0;
  c.rect(9, top + 13, 4, 12 - lift, 'tabbyOrange');
  c.rect(18, top + 13 - lift, 4, 12 + lift, 'misoOrange');
  c.rect(9, 43 - lift, 4, 2, 'brothGold');
  c.rect(18, 43, 4, 2, 'brothGold');
  // Torso
  c.ellipse(16, top + 9, 8, 10, 'tabbyOrange');
  c.rect(22, top + 4, 2, 12, 'misoOrange');
  c.rect(8, top + 16, 16, 2, 'misoOrange');
}

function pattern(c, anim, frame) {
  if (anim === 'slurp') {
    c.bitmap(11, 32, ['p..p', '.pp.', 'p..p'], { p: 'woodMid' });
    c.rect(14, 36, 4, 3, 'parchment');
    return;
  }
  const dy = anim === 'idle' ? [0, 1, 0, 1][frame] : [0, 1, 0, 1, 0, 1][frame];
  c.bitmap(13, 24 + dy, ['p...p', '.p.p.', '..p..', '.p.p.'], { p: 'woodMid' });
  c.rect(14, 32 + dy, 4, 3, 'parchment');
  c.set(16, 22 + dy, 'brothGold');
}

function head(c, anim, frame) {
  let hx = 16;
  let hy = 14;
  if (anim === 'walk') {
    hx = 14 + [0, 1, 2, 1, 0, -1][frame];
    hy = 15;
  }
  if (anim === 'slurp') hy = 16 + (frame % 2);
  // Head silhouette: rounded 20x16.
  c.ellipse(hx + 1, hy + 1, 10, 8, 'tabbyOrange');
  c.rect(hx - 7, hy + 7, 15, 5, 'tabbyOrange');
  c.rect(hx - 7, hy + 11, 15, 2, 'misoOrange');
  c.rect(hx + 8, hy + 2, 2, 8, 'misoOrange');
  c.rect(hx - 6, hy, 12, 2, 'brothGold');
  c.bitmap(hx - 2, hy + 2, ['p.p', '.p.', 'p.p'], { p: 'woodMid' });
  if (anim === 'walk') {
    // Left-facing muzzle and nose.
    c.rect(hx - 10, hy + 8, 4, 3, 'parchment');
    c.set(hx - 10, hy + 8, 'sakura');
  } else {
    c.rect(hx - 3, hy + 10, 8, 3, 'parchment');
    c.set(hx, hy + 10, 'sakura');
  }
}

function ears(c, anim, frame) {
  const y = anim === 'slurp' ? 8 + (frame % 2) : anim === 'walk' ? 9 : 6;
  const x = anim === 'walk' ? 14 : 16;
  c.bitmap(x - 8, y, ['oo.....oo', 'oep...peo', '.pp...pp.'], K);
  c.rect(x - 7, y + 3, 14, 1, 'woodMid');
}

function expression(c, anim, frame) {
  const hy = anim === 'slurp' ? 16 + (frame % 2) : anim === 'walk' ? 15 : 14;
  const hx = anim === 'walk' ? 14 + [0, 1, 2, 1, 0, -1][frame] : 16;
  if (anim === 'slurp') {
    // Happy closed eyes, a smile that opens and closes, and a blush that pulses.
    c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: 'ink' });
    c.rect(hx + 4, hy + 6, 3, 2, 'ink');
    c.set(hx - 1, hy + 11, 'ink');
    c.rect(hx - 3, hy + 12, 5, 1, frame % 2 ? 'ink' : 'crimsonDeep');
    c.set(hx - 5, hy + 10, frame % 2 === 0 ? 'sakura' : 'paperPink');
    c.set(hx + 6, hy + 10, frame % 3 === 0 ? 'sakura' : 'paperPink');
    if (frame >= 3) c.rect(hx - 2 + (frame - 3), hy + 12, 1, 1, 'brothGold');
    return;
  }
  const blink = anim === 'idle' && frame === 2;
  if (blink) {
    c.rect(hx - 5, hy + 7, 3, 1, 'ink');
    c.rect(hx + 3, hy + 7, 3, 1, 'ink');
  } else {
    c.rect(hx - 5, hy + 6, 3, 4, 'ink');
    c.rect(hx + 3, hy + 6, 3, 4, 'ink');
    c.set(hx - 4, hy + 6, 'steamWhite');
    c.set(hx + 4, hy + 6, 'steamWhite');
  }
  c.set(hx - 6, hy + 10, 'paperPink');
  c.set(hx + 7, hy + 10, 'paperPink');
}

function accessory(c, anim) {
  if (anim !== 'slurp') return;
  // Scarf around the neck, hanging to one side.
  c.rect(8, 25, 16, 4, 'crimsonDeep');
  c.rect(9, 28, 5, 7, 'crimsonDeep');
  c.rect(9, 33, 5, 1, 'chiliRed');
  c.rect(20, 28, 3, 4, 'plumRose');
  c.set(10, 30, 'blossomPale');
}

/** Paint a 1px ink outline around every opaque silhouette pixel. */
function inkOutline(c) {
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

function frame(anim, i) {
  const c = blank();
  tail(c, anim, i);
  body(c, anim, i);
  pattern(c, anim, i);
  head(c, anim, i);
  ears(c, anim, i);
  expression(c, anim, i);
  accessory(c, anim);
  return inkOutline(c).toImage();
}

/** 4 idle + 6 walk + 6 slurp frames, all 32x48. */
export function tabbyFrames() {
  const out = [];
  for (const [anim, count] of [
    ['idle', 4],
    ['walk', 6],
    ['slurp', 6],
  ])
    for (let i = 0; i < count; i++)
      out.push({ key: `cat/tabby/${anim}_${i}`, image: frame(anim, i) });
  return out;
}
