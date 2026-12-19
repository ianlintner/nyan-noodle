// Wearable cat accessories: bow, scarf, bell and the staff apron.
// Every frame is a 32x48 transparent overlay on a cat frame.
import { CanvasV2 } from '../canvas.mjs';
import { applyOutline } from './layers.mjs';

function bow(c) {
  c.bitmap(8, 25, ['.pp....pp.', 'pPPp..pPPp', '.pp....pp.'], {
    p: 'plumRose',
    P: 'rosewood',
  });
  c.rect(15, 26, 2, 3, 'crimsonDeep');
  c.set(16, 27, 'blossomPale');
}

function scarf(c) {
  c.rect(8, 25, 16, 4, 'crimsonDeep');
  c.rect(9, 28, 5, 8, 'crimsonDeep');
  c.rect(9, 34, 5, 1, 'chiliRed');
  c.rect(20, 28, 3, 5, 'plumRose');
  c.set(10, 30, 'blossomPale');
  c.set(21, 31, 'blossomPale');
}

function bell(c) {
  c.rect(9, 25, 14, 3, 'crimsonDeep');
  c.ellipse(16, 31, 4, 4, 'brothGold');
  c.rect(14, 32, 4, 1, 'woodMid');
  c.set(16, 34, 'woodDark');
  c.set(15, 29, 'glowPale');
}

function apron(c) {
  // Bib plus skirt, with a stitched pocket and two neck straps.
  c.rect(12, 25, 8, 5, 'cream');
  c.rect(10, 30, 12, 12, 'cream');
  c.rect(9, 31, 14, 2, 'warmIvory');
  c.rect(11, 35, 10, 1, 'pebbleLight');
  c.rect(12, 37, 8, 4, 'warmIvory');
  c.rect(13, 38, 6, 2, 'seafoamGlaze');
  c.set(15, 39, 'steamWhite');
  c.set(12, 27, 'crimsonDeep');
  c.set(19, 27, 'crimsonDeep');
}

const DRAW = { bow, scarf, bell, apron };

export function accessoryFrames() {
  return Object.entries(DRAW).map(([name, draw]) => {
    const c = new CanvasV2(32, 48);
    draw(c);
    return { key: `acc/${name}`, image: applyOutline(c).toImage() };
  });
}
