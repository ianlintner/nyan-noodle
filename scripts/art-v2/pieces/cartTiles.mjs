// Cart trim tiles: curb stone base and striped indigo awning, both 32x32.
// Every tile is a fully opaque 32x32 plate with a lit upper-left edge.
import { CanvasV2 } from '../canvas.mjs';

function curb(i) {
  const c = new CanvasV2(32, 32);
  c.rect(0, 0, 32, 32, i === 0 ? 'stone' : 'slate');
  // Chamfered paver cap with a lit upper-left bevel.
  c.rect(1, 1, 30, 1, 'pebbleLight');
  c.rect(1, 2, 1, 28, 'catGrey');
  c.rect(2, 30, 29, 1, 'shadowSlate');
  c.rect(30, 3, 1, 26, 'shadowSlate');
  const seams = i === 0 ? [8, 24] : [0, 16];
  for (const x of seams) {
    c.rect(x, 2, 1, 28, 'shadowSlate');
    c.rect(x + 1, 3, 1, 26, 'stone');
  }
  c.rect(4, 9, 3, 1, 'catGrey');
  c.rect(18, 21, 4, 1, 'catGrey');
  if (i === 1) {
    c.rect(21, 7, 2, 2, 'lavenderSleep'); // rain puddle glint
    c.rect(10, 24, 3, 1, 'pebbleLight');
  }
  return c.toImage();
}

function awning(i) {
  const c = new CanvasV2(32, 32);
  c.rect(0, 0, 32, 32, 'norenIndigo');
  c.rect(0, 0, 32, 2, 'woodDark');
  c.rect(0, 2, 32, 1, 'woodLight');
  // Indigo/cream stripes running the width of the eave.
  const bands = i === 0 ? [4, 14, 24] : [0, 10, 20, 30];
  for (const x of bands) c.rect(x, 3, 5, 26, 'cream');
  // Soft vertical folds over the cloth, with lit left side.
  for (let x = 0; x < 32; x += 4) {
    c.rect(x, 3, 1, 26, 'duskPeriwinkle');
    c.rect(x + 1, 3, 1, 26, 'nightBlue');
  }
  c.rect(0, 27, 32, 1, 'shadowSlate');
  c.rect(0, 28, 32, 3, 'woodUmber');
  c.rect(0, 29, 32, 1, 'woodMid');
  if (i === 1) c.rect(13, 12, 6, 1, 'crimsonDeep'); // shop seal
  return c.toImage();
}

export function cartTrimFrames() {
  return [
    { key: 'tile/cart_curb_0', image: curb(0) },
    { key: 'tile/cart_curb_1', image: curb(1) },
    { key: 'tile/cart_awning_0', image: awning(0) },
    { key: 'tile/cart_awning_1', image: awning(1) },
  ];
}
