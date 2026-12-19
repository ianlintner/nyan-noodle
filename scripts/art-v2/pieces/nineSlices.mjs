// Ten nine-slice skins matching the merged NN-G1 SLICE_SKINS descriptors.
// Corners are painted pieces; the centre band repeats so stretched widgets keep
// their 1 px ink perimeter and their highlight/shadow rails.
import { CanvasV2 } from '../canvas.mjs';

// key, size, inset, fill, edge, shine, secondary accent.
const SKINS = [
  ['ui/pill_hud', 24, 16, 8, 'parchment', 'woodUmber', 'warmIvory', 'brothGold'],
  ['ui/btn_hero', 24, 24, 8, 'brothGold', 'woodDark', 'lanternYellow', 'chashuCrust'],
  ['ui/btn_cream', 24, 24, 8, 'cream', 'woodDark', 'parchment', 'brothGold'],
  ['ui/toast_lantern', 24, 24, 8, 'lanternYellow', 'shoyuDark', 'glowPale', 'brothGold'],
  ['ui/bubble_cream', 24, 24, 8, 'cream', 'ink', 'parchment', 'blossomPale'],
  ['ui/sheet_oak', 32, 32, 10, 'cream', 'woodDark', 'parchment', 'woodUmber'],
  ['ui/tray_wood', 24, 24, 8, 'woodUmber', 'woodDark', 'caramelFur', 'shoyuDark'],
  ['ui/modal_frame', 32, 32, 10, 'parchment', 'woodDark', 'warmIvory', 'brothGold'],
  ['ui/tab_bookmark', 24, 24, 8, 'brothGold', 'woodDark', 'lanternYellow', 'shoyuDark'],
  ['ui/card_parchment', 32, 32, 10, 'parchment', 'woodDark', 'warmIvory', 'seafoamGlaze'],
];

function paint(key, w, h, i, fill, edge, shine, accent) {
  const c = new CanvasV2(w, h);
  c.rect(0, 0, w, h, fill);
  // Rails: 1 px outer ink, 1 px bright inner top/left, 1 px darker bottom/right.
  c.rect(0, 0, w, 1, edge);
  c.rect(0, h - 1, w, 1, edge);
  c.rect(0, 0, 1, h, edge);
  c.rect(w - 1, 0, 1, h, edge);
  c.rect(1, 1, w - 2, 1, shine);
  c.rect(1, 1, 1, h - 2, shine);
  c.rect(1, h - 2, w - 2, 1, accent);
  c.rect(w - 2, 1, 1, h - 2, accent);
  // Corner rivets sit inside the insets so nine-slice stretching cannot eat them.
  for (const [x, y] of [
    [i - 2, 2],
    [w - i + 1, 2],
    [i - 2, h - 3],
    [w - i + 1, h - 3],
  ]) {
    c.set(x, y, edge);
    c.set(x, y - 1, shine);
  }
  // A thin ruled centre line gives stretched panels a hand-painted seam.
  for (let x = i; x < w - i; x++) c.set(x, h - i + 1, accent);
  for (let y = i; y < h - i; y++) c.set(w - i + 1, y, accent);
  return { key, image: c.toImage() };
}

export function nineSliceFrames() {
  return SKINS.map(([key, w, h, i, fill, edge, shine, accent]) =>
    paint(key, w, h, i, fill, edge, shine, accent),
  );
}
