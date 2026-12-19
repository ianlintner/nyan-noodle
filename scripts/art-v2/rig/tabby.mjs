// Code-drawn tabby cat: layered back-to-front, then an ink outline around the silhouette.
// Layers: tail, body, pattern, head, ears, expression, accessory.
// The layer primitives live in layers.mjs; this file pins the 16 NN-A0 frames.
import { CanvasV2 } from '../canvas.mjs';
import {
  PALETTE_MAP,
  drawTail,
  drawBody,
  drawPattern,
  drawHead,
  drawEars,
  applyOutline,
  headX,
  headY,
} from './layers.mjs';

const P = PALETTE_MAP.tabby;
const W = 32;
const H = 48;

function expression(c, anim, frame) {
  const hy = headY(anim, frame);
  const hx = headX(anim, frame);
  if (anim === 'slurp') {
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
  c.rect(8, 25, 16, 4, 'crimsonDeep');
  c.rect(9, 28, 5, 7, 'crimsonDeep');
  c.rect(9, 33, 5, 1, 'chiliRed');
  c.rect(20, 28, 3, 4, 'plumRose');
  c.set(10, 30, 'blossomPale');
}

function frame(anim, i) {
  const c = new CanvasV2(W, H);
  drawTail(c, anim, i, P);
  drawBody(c, anim, i, P);
  drawPattern(c, anim, i, P);
  drawHead(c, anim, i, P);
  drawEars(c, anim, i, P);
  expression(c, anim, i);
  accessory(c, anim);
  return applyOutline(c).toImage();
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
