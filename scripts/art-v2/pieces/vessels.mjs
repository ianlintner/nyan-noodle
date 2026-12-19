// Counter vessels: a wide stockpot with a visible flame and a woven basket.
// 64x64, 1px ink perimeter, upper-left key light. All pixels are PALETTE_V2.
import { CanvasV2 } from '../canvas.mjs';

function outline(c) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < c.w && y < c.h && c.at(x, y)[3] !== 0;
  const edge = [];
  const add = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (!solid(x, y)) {
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))
          add.push([x, y]);
        continue;
      }
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))
        edge.push([x, y]);
    }
  for (const [x, y] of edge) c.set(x, y, 'ink');
  for (const [x, y] of add) c.set(x, y, 'ink');
  return c;
}

function flame(c, i) {
  // Three staggered tongues lick the pot base; the middle frame burns highest.
  c.rect(21, 51, 22, 3, 'ink');
  c.rect(22, 52, 20, 2, 'misoOrange');
  const tongues = [
    [26, 45, 4, 6],
    [30, 42, 5, 9],
    [35, 46, 4, 5],
    [40, 44, 3, 7],
  ];
  for (let t = 0; t < tongues.length; t++) {
    const [x, y, w, h] = tongues[t];
    const lift = i === 1 ? 2 : i === 2 ? 1 : 0;
    c.rect(x, y - lift + (t % 2), w, h - (t % 2), 'chiliRed');
    c.rect(x + 1, y - lift + 2, Math.max(1, w - 2), h - 3, 'misoOrange');
    c.rect(x + 1, y - lift + 4, Math.max(1, w - 2), Math.max(2, h - 6), 'brothGold');
  }
  c.rect(25, 51, 14, 2, 'glowPale');
  if (i === 1) c.rect(30, 40, 3, 2, 'glowPale');
}

function pot(i) {
  const c = new CanvasV2(64, 64);
  // Broad iron stockpot: the silhouette must read wider than it is tall.
  c.ellipse(32, 27, 27, 10, 'ink');
  c.rect(5, 26, 54, 21, 'shadowSlate');
  c.rect(7, 28, 50, 17, 'slate');
  c.rect(8, 29, 48, 2, 'stone'); // upper-left keylight on the metal
  c.rect(9, 31, 3, 12, 'pebbleLight');
  c.rect(53, 28, 4, 17, 'nightBlue'); // right-hand falloff
  c.rect(8, 44, 48, 3, 'shadowSlate');
  // Riveted handles.
  c.rect(1, 29, 5, 4, 'ink');
  c.rect(2, 30, 3, 2, 'stone');
  c.rect(58, 29, 5, 4, 'ink');
  c.rect(59, 30, 3, 2, 'stone');
  // Broth surface and a few floating aromatics; different each frame.
  c.ellipse(32, 25, 24, 8, 'ink');
  c.ellipse(32, 25, 22, 6, i === 2 ? 'misoOrange' : 'brothGold');
  c.ellipse(31, 24, 18, 4, i === 2 ? 'amberSky' : 'lanternYellow');
  for (let n = 0; n < 4; n++) {
    const x = 18 + n * 9 + (i === 1 ? 2 : 0);
    const y = 23 + (n % 2) * 2;
    c.rect(x, y, 4, 1, 'scallion');
    c.set(x + 1, y, 'noriGreen');
  }
  if (i === 1) c.rect(28, 22, 6, 2, 'chashuCrust');
  if (i === 2) c.rect(37, 26, 5, 1, 'noriGreen');
  // Steam wisps, offset per frame to make a readable simmer loop.
  c.rect(19 - i, 12, 2, 5, 'steamWhite');
  c.rect(21 - i, 10, 2, 3, 'pebbleLight');
  c.rect(41 + i, 11, 2, 5, 'steamWhite');
  c.rect(43 + i, 9, 2, 3, 'pebbleLight');
  flame(c, i);
  c.rect(14, 54, 36, 3, 'woodUmber');
  c.rect(16, 55, 32, 1, 'woodMid');
  return outline(c).toImage();
}

function basket() {
  const c = new CanvasV2(64, 64);
  // Shallow woven basket; the rim is an ellipse and the weave is horizontal.
  c.ellipse(32, 28, 24, 8, 'woodDark');
  c.ellipse(32, 27, 22, 6, 'woodLight');
  c.ellipse(32, 27, 19, 4, 'tatami');
  c.rect(10, 29, 44, 20, 'woodMid');
  c.rect(12, 31, 40, 16, 'woodLight');
  for (let y = 32; y < 48; y += 3) {
    c.rect(12, y, 40, 1, 'woodMid');
    for (let x = 14 + ((y / 3) % 2) * 3; x < 51; x += 6) c.rect(x, y - 1, 1, 3, 'woodUmber');
  }
  c.rect(11, 31, 2, 15, 'parchment'); // lit upper-left weave
  c.rect(50, 31, 3, 15, 'woodDark');
  c.rect(13, 47, 38, 2, 'woodUmber');
  // Noodles and greens heaped inside.
  for (let n = 0; n < 5; n++) {
    const x = 17 + n * 7;
    c.rect(x, 25 - (n % 2), 6, 2, 'cream');
    c.rect(x + 1, 24 - (n % 2), 4, 1, 'parchment');
  }
  c.ellipse(24, 23, 4, 2, 'noriGreen');
  c.rect(38, 23, 5, 2, 'scallion');
  c.rect(44, 25, 3, 2, 'chashuCrust');
  c.rect(17, 50, 30, 3, 'woodUmber'); // grounded foot
  return outline(c).toImage();
}

export function vesselFrames() {
  return [
    { key: 'food/vessel_pot_0', image: pot(0) },
    { key: 'food/vessel_pot_1', image: pot(1) },
    { key: 'food/vessel_pot_2', image: pot(2) },
    { key: 'food/vessel_basket', image: basket() },
  ];
}
