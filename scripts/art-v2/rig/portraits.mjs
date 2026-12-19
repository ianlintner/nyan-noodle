// Cat portraits: 24x24 chat bubbles and 48x48 staff busts, all on ui-food-0.
import { CanvasV2 } from '../canvas.mjs';
import { PALETTE_MAP, applyOutline } from './layers.mjs';

const COATS = ['tabby', 'grey', 'black', 'white'];
const LABEL = { tabby: 'T', grey: 'G', black: 'B', white: 'W' };

function bubble(coat) {
  const P = PALETTE_MAP[coat];
  const c = new CanvasV2(24, 24);
  c.ellipse(12, 11, 10, 8, 'parchment');
  c.bitmap(8, 17, ['......', '..pp..', '.pp...'], { p: 'parchment' });
  c.ellipse(12, 10, 7, 5, P.primary);
  c.rect(7, 6, 2, 3, P.primary);
  c.rect(15, 6, 2, 3, P.primary);
  c.rect(9, 9, 2, 2, P.eye);
  c.rect(14, 9, 2, 2, P.eye);
  c.set(10, 9, P.highlight);
  c.set(15, 9, P.highlight);
  c.set(12, 12, P.nose);
  c.set(11, 14, P.blush);
  c.set(14, 14, P.blush);
  if (coat === 'black') {
    c.rect(9, 9, 2, 1, 'brothGold');
    c.rect(14, 9, 2, 1, 'brothGold');
    c.rect(10, 13, 5, 1, 'charcoalFur');
    c.rect(9, 12, 2, 1, 'brothGold');
    c.rect(14, 12, 2, 1, 'brothGold');
  }
  return applyOutline(c).toImage();
}

function bust(coat) {
  const P = PALETTE_MAP[coat];
  const c = new CanvasV2(48, 48);
  c.ellipse(24, 40, 16, 5, 'norenIndigo');
  c.ellipse(24, 37, 12, 9, P.primary);
  c.rect(15, 37, 18, 6, P.secondary);
  c.rect(18, 38, 12, 4, 'cream');
  c.rect(20, 40, 8, 2, 'seafoamGlaze');
  c.ellipse(24, 19, 13, 11, P.primary);
  c.bitmap(13, 6, ['oo.....oo', 'oep...peo', '.pp...pp.'], {
    o: P.primary,
    e: P.earInner,
    p: P.accent,
  });
  c.rect(18, 16, 4, 5, P.eye);
  c.rect(27, 16, 4, 5, P.eye);
  c.set(19, 16, P.highlight);
  c.set(28, 16, P.highlight);
  c.rect(22, 23, 5, 3, P.muzzle);
  c.set(24, 23, P.nose);
  c.set(20, 27, P.blush);
  c.set(29, 27, P.blush);
  c.rect(14, 12, 3, 1, P.accent);
  c.rect(32, 12, 3, 1, P.accent);
  if (coat === 'black') {
    c.rect(18, 16, 4, 2, 'brothGold');
    c.rect(27, 16, 4, 2, 'brothGold');
    c.rect(20, 26, 9, 1, 'charcoalFur');
    c.set(24, 23, 'plumRose');
    c.rect(20, 22, 4, 1, 'brothGold');
    c.rect(25, 22, 4, 1, 'brothGold');
    c.rect(15, 12, 3, 1, 'brothGold');
    c.rect(31, 12, 3, 1, 'brothGold');
  }
  // A tiny initial on the apron pocket marks each staff portrait.
  c.set(24, 41, 'crimsonDeep');
  c.set(LABEL[coat] === 'B' ? 23 : 25, 41, 'crimsonDeep');
  return applyOutline(c).toImage();
}

export function portraitFrames() {
  const out = [];
  for (const coat of COATS) {
    out.push({ key: `portrait/bubble_${coat}`, image: bubble(coat) });
    out.push({ key: `portrait/bust_${coat}`, image: bust(coat) });
  }
  return out;
}
