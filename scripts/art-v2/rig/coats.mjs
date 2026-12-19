// New coat/animation frames. tabbyFrames() (NN-A0) stays in tabby.mjs; this file
// adds the 92 frames that complete 4 coats x 6 anims (108 total).
import { CanvasV2 } from '../canvas.mjs';
import {
  PALETTE_MAP,
  drawTail,
  drawBody,
  drawPattern,
  drawHead,
  drawEars,
  applyOutline,
  headY,
} from './layers.mjs';

const W = 32;
const H = 48;
const COATS = ['grey', 'black', 'white'];
const ANIMS = ['sit', 'happy', 'sleepy'];
const COUNTS = { idle: 4, walk: 6, sit: 3, slurp: 6, happy: 4, sleepy: 4 };

/** Seated torso: inset from both sides so trimming always leaves 1px of air. */
function seatedBody(c, P, frame, dy = 0) {
  c.ellipse(16, 35 + dy, 8, 7, P.primary);
  c.rect(11, 38 + dy, 10, 3, P.secondary);
  c.rect(12, 40 + dy, 3, 2, P.belly);
  c.rect(18, 40 + dy, 3, 2, P.belly);
  c.rect(13, 33 + dy, 6, 2, P.accent);
  c.set(16, 32 + dy, P.gold);
}

/** Muzzle and eyes for the new poses; every frame has a distinct accent. */
function poseFace(c, P, anim, frame, hy) {
  const hx = 16;
  const nose = P.nose;
  c.rect(hx - 3, hy + 10, 8, 3, P.muzzle);
  c.set(hx, hy + 10, nose);
  if (anim === 'sit') {
    c.rect(hx - 5, hy + 6, 3, 4, P.eye);
    c.rect(hx + 3, hy + 6, 3, 4, P.eye);
    c.set(hx - 4, hy + 6, P.highlight);
    c.set(hx + 4, hy + 6, P.highlight);
    // A flicking ear/tail tip differentiates the three sit frames.
    c.set(10 + frame, hy + 12, P.blush);
    c.set(hx - 2, hy + 13 - (frame % 2), P.blush);
  } else if (anim === 'happy') {
    c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: P.eye });
    c.rect(hx + 4, hy + 6, 3, 2, P.eye);
    c.rect(hx - 3, hy + 12, 5, 1, frame % 2 ? P.eye : P.blush);
    c.set(hx - 5, hy + 10, frame % 2 ? P.blush : P.highlight);
    c.set(hx + 6, hy + 10, frame % 3 ? P.blush : P.highlight);
    // A little tongue/whisker bounces between frames.
    c.rect(hx - 2 + (frame % 3), hy + 13, 1, 1, P.gold);
  } else {
    // sleepy
    c.rect(hx - 5, hy + 7, 3, 1, P.eye);
    c.rect(hx + 3, hy + 7, 3, 1, P.eye);
    c.set(hx - 1, hy + 12, P.eye);
    c.rect(hx - 2, hy + 13, 3 - (frame % 2), 1, P.dark);
    if (frame >= 2) c.set(hx + 6 + (frame - 2), hy - 1, P.highlight);
  }
}

/** Extra markings for the three new coats so their idle/walk/slurp read differently. */
function coatMarks(c, coat, P, anim, frame) {
  if (coat === 'grey') {
    c.rect(10, 28 + (frame % 2), 2, 5, P.accent);
    c.set(21, 30, P.highlight);
  } else if (coat === 'black') {
    // Gold iris ring, charcoal chin rim: face features stay readable on dark fur.
    c.rect(13, 26, 3, 1, P.gold);
    c.rect(19, 26, 3, 1, P.gold);
    // Ear interiors: a thin gold wedge keeps black ears legible on dark ground.
    c.rect(10, anim === 'walk' ? 9 : 6, 2, 1, P.gold);
    c.rect(21, anim === 'walk' ? 9 : 6, 2, 1, P.gold);
    c.rect(13, 27, 6, 1, P.secondary);
    c.set(16, 27, P.gold);
    c.rect(12, 24 + (frame % 2), 2, 1, P.highlight);
    c.rect(21, 24, 2, 1, P.highlight);
    // Chin and muzzle rim: gold pixels separate the face from charcoal fur.
    c.rect(12, 28, 2, 1, P.gold);
    c.rect(19, 28, 2, 1, P.gold);
    c.rect(14, 30, 5, 1, P.gold);
    c.set(11, 27, P.gold);
    c.set(21, 27, P.gold);
  } else {
    c.rect(11, 31, 2, 3, P.accent);
    c.set(21, 33 + (frame % 2), P.blush);
  }
}

function standardFrame(coat, anim, frame) {
  const P = PALETTE_MAP[coat];
  const c = new CanvasV2(W, H);
  const earShape = coat === 'white' ? 1 : 0;
  const tailShape = coat === 'black' ? 2 : coat === 'grey' ? 1 : 0;
  drawTail(c, anim, frame, P, tailShape);
  drawBody(c, anim, frame, P);
  drawPattern(c, anim, frame, P);
  drawHead(c, anim, frame, P);
  drawEars(c, anim, frame, P, earShape);
  coatMarks(c, coat, P, anim, frame);
  const hy = headY(anim, frame);
  const hx = anim === 'walk' ? 14 + [0, 1, 2, 1, 0, -1][frame] : 16;
  if (anim === 'slurp') {
    c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: P.eye });
    c.rect(hx + 4, hy + 6, 3, 2, P.eye);
    c.set(hx - 1, hy + 11, P.eye);
    c.rect(hx - 3, hy + 12, 5, 1, frame % 2 ? P.eye : P.blush);
    c.set(hx - 5, hy + 10, frame % 2 === 0 ? P.blush : P.highlight);
    c.set(hx + 6, hy + 10, frame % 3 === 0 ? P.blush : P.highlight);
    if (frame >= 3) c.rect(hx - 2 + (frame - 3), hy + 12, 1, 1, P.gold);
  } else {
    const blink = anim === 'idle' && frame === 2;
    if (blink) {
      c.rect(hx - 5, hy + 7, 3, 1, P.eye);
      c.rect(hx + 3, hy + 7, 3, 1, P.eye);
    } else {
      c.rect(hx - 5, hy + 6, 3, 4, P.eye);
      c.rect(hx + 3, hy + 6, 3, 4, P.eye);
      c.set(hx - 4, hy + 6, P.highlight);
      c.set(hx + 4, hy + 6, P.highlight);
    }
    c.set(hx - 6, hy + 10, P.blush);
    c.set(hx + 7, hy + 10, P.blush);
  }
  return applyOutline(c).toImage();
}

function poseFrame(coat, anim, frame) {
  const P = PALETTE_MAP[coat];
  const c = new CanvasV2(W, H);
  const tailShape = anim === 'sleepy' ? 2 : 1;
  const earShape = coat === 'white' ? 1 : 0;
  drawTail(c, 'slurp', frame, P, tailShape);
  seatedBody(c, P, frame, frame === 1 ? 1 : 0);
  drawHead(c, 'slurp', frame, P);
  drawEars(c, 'slurp', frame, P, earShape);
  poseFace(c, P, anim, frame, headY('slurp', frame));
  if (coat === 'black') {
    c.rect(13, 26, 3, 1, 'brothGold');
    c.rect(19, 26, 3, 1, 'brothGold');
    c.set(16, 27, 'brothGold');
    c.rect(12, 24, 2, 1, 'brothGold');
    c.rect(10, 8 + (frame % 2), 2, 1, 'brothGold');
    c.rect(21, 8 + (frame % 2), 2, 1, 'brothGold');
    c.rect(14, 30, 5, 1, 'brothGold');
    c.rect(12, 28, 2, 1, 'brothGold');
    c.rect(19, 28, 2, 1, 'brothGold');
  }
  return applyOutline(c).toImage();
}

/** 11 new tabby poses + 81 frames for grey/black/white = 92 new frames. */
export function coatFrames() {
  const out = [];
  for (const anim of ANIMS)
    for (let i = 0; i < COUNTS[anim]; i++)
      out.push({ key: `cat/tabby/${anim}_${i}`, image: poseFrame('tabby', anim, i) });
  for (const coat of COATS)
    for (const [anim, count] of Object.entries(COUNTS))
      for (let i = 0; i < count; i++)
        out.push({
          key: `cat/${coat}/${anim}_${i}`,
          image:
            anim === 'sit' || anim === 'happy' || anim === 'sleepy'
              ? poseFrame(coat, anim, i)
              : standardFrame(coat, anim, i),
        });
  return out;
}
