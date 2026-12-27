// NN-A2.3 accessories: 9 customer pieces + 2 staff uniform tiers.
// All are 32x48 transparent overlays over a cat frame, inset from x=0/31.
import { CanvasV2 } from '../canvas.mjs';
import { applyOutline } from './layers.mjs';

function yuzuLeaf(c) {
  c.ellipse(16, 8, 5, 3, 'scallion');
  c.rect(15, 8, 2, 4, 'noriGreen');
  c.set(13, 7, 'sproutLight');
  c.set(19, 9, 'bambooMid');
}
function kabuto(c) {
  c.bitmap(8, 4, ['...pp...', '..pppp..', '.pppppp.', 'pppppppp'], { p: 'norenIndigo' });
  c.rect(7, 7, 18, 2, 'nightBlue');
  c.rect(14, 1, 4, 4, 'brothGold');
  c.set(9, 5, 'steamWhite');
}
function starPin(c) {
  c.bitmap(12, 7, ['..p..', 'ppppp', '.ppp.', '.p.p.'], { p: 'brothGold' });
  c.rect(15, 13, 2, 4, 'lanternYellow');
}
function glasses(c) {
  c.rect(8, 19, 6, 5, 'ink');
  c.rect(18, 19, 6, 5, 'ink');
  c.rect(14, 20, 4, 1, 'ink');
  c.rect(10, 20, 2, 3, 'steamWhite');
  c.rect(20, 20, 2, 3, 'steamWhite');
}
function hachimaki(c) {
  c.rect(8, 6, 16, 3, 'cream');
  c.rect(9, 5, 14, 1, 'steamWhite');
  c.set(12, 7, 'chiliRed');
  c.set(16, 7, 'chiliRed');
  c.set(20, 7, 'chiliRed');
  c.rect(24, 5, 3, 7, 'cream');
}
function leafHood(c) {
  c.ellipse(16, 10, 10, 7, 'mossDeep');
  c.ellipse(16, 12, 7, 5, 'bambooMid');
  c.ellipse(16, 14, 5, 3, 'mossDeep');
  c.set(16, 9, 'sproutLight');
  c.set(11, 10, 'sproutLight');
}
function kitsuneMask(c) {
  c.bitmap(9, 16, ['pp......pp', 'ppp....ppp', '.pppppppp.', '..pppppp..'], {
    p: 'catWhite',
  });
  c.rect(11, 18, 3, 2, 'crimsonDeep');
  c.rect(19, 18, 3, 2, 'crimsonDeep');
  c.set(16, 22, 'chiliRed');
}
function sakuraFlower(c) {
  c.bitmap(11, 4, ['.p.p.', 'ppppp', '.ppp.', '.p.p.'], { p: 'sakura' });
  c.set(15, 6, 'brothGold');
  c.rect(14, 10, 3, 4, 'noriGreen');
}
function knitBeanie(c) {
  c.ellipse(16, 8, 9, 5, 'plumRose');
  c.rect(8, 8, 16, 3, 'rosewood');
  c.rect(9, 5, 14, 1, 'blossomPale');
  c.ellipse(16, 3, 3, 2, 'blossomPale');
}
function uniformHappi(c) {
  // Tier 2: indigo happi coat over the apron, with pale collar and sleeve bands.
  c.rect(11, 25, 10, 6, 'norenIndigo');
  c.rect(8, 29, 16, 14, 'norenIndigo');
  c.rect(9, 30, 14, 2, 'nightBlue');
  c.rect(7, 32, 3, 8, 'norenIndigo');
  c.rect(22, 32, 3, 8, 'norenIndigo');
  c.rect(7, 37, 3, 2, 'cream');
  c.rect(22, 37, 3, 2, 'cream');
  c.rect(13, 26, 6, 2, 'cream');
  c.rect(12, 36, 8, 4, 'nightBlue');
  c.set(16, 38, 'sakura');
}
function uniformMaster(c) {
  // Tier 3: master chef double-breasted coat and tall toque.
  c.rect(11, 24, 10, 6, 'steamWhite');
  c.rect(8, 29, 16, 14, 'steamWhite');
  c.rect(9, 30, 14, 2, 'cream');
  c.rect(7, 32, 3, 9, 'steamWhite');
  c.rect(22, 32, 3, 9, 'steamWhite');
  c.rect(10, 35, 5, 2, 'pebbleLight');
  c.rect(17, 35, 5, 2, 'pebbleLight');
  c.rect(11, 40, 10, 2, 'pebbleLight');
  c.set(13, 31, 'brothGold');
  c.set(19, 31, 'brothGold');
  // Toque: tall pleated crown sitting above the head.
  c.rect(9, 4, 14, 5, 'steamWhite');
  c.rect(8, 2, 16, 3, 'cream');
  for (const x of [10, 13, 16, 19, 22]) c.set(x, 3, 'pebbleLight');
  c.rect(10, 8, 12, 2, 'cream');
}

const DRAW = {
  yuzu_leaf: yuzuLeaf,
  kabuto,
  star_pin: starPin,
  glasses,
  hachimaki,
  leaf_hood: leafHood,
  kitsune_mask: kitsuneMask,
  sakura_flower: sakuraFlower,
  knit_beanie: knitBeanie,
  uniform_happi: uniformHappi,
  uniform_master: uniformMaster,
};

export const A2_ACCESSORY_IDS = Object.keys(DRAW);

/** 11 overlay frames: 9 customer accessories + 2 staff uniform tiers. */
export function a2AccessoryFrames() {
  return A2_ACCESSORY_IDS.map((name) => {
    const c = new CanvasV2(32, 48);
    DRAW[name](c);
    return { key: `acc/${name}`, image: applyOutline(c).toImage() };
  });
}
