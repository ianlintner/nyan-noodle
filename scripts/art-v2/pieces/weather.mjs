// Weather FX: a diagonal 45-degree rain streak and a tumbling sakura petal.
import { CanvasV2 } from '../canvas.mjs';

function rainDrop() {
  const c = new CanvasV2(8, 16);
  // Slanted 45-degree streak, airy glint at the leading tip.
  for (let y = 1; y < 14; y++) {
    const x = Math.min(7, Math.floor(y / 2));
    c.set(x, y, 'seafoamGlaze');
    if (y > 3 && y < 12) c.set(Math.max(0, x - 1), y, 'duskPeriwinkle');
  }
  c.set(0, 1, 'steamWhite');
  c.set(1, 2, 'pebbleLight');
  c.set(6, 14, 'lavenderSleep');
  return c.toImage();
}

function petal() {
  const c = new CanvasV2(8, 8);
  c.ellipse(3, 3, 2, 2, 'paperPink');
  c.rect(2, 2, 3, 2, 'sakura');
  c.set(3, 2, 'blossomPale');
  c.set(5, 5, 'rosewood');
  c.set(1, 4, 'paperPink');
  return c.toImage();
}

// NN-A2.5: the two legacy frames above stay byte-identical (FRAMES[0..222]
// source pixels are pinned). Everything below is appended strictly after the
// A2.4 rows, so no earlier frame key or pixel changes.
function ripple(phase) {
  const c = new CanvasV2(16, 8);
  const colors = ['seafoamGlaze', 'pebbleLight', 'duskPeriwinkle'];
  const tint = colors[phase % colors.length];
  c.rect(1, 3, 14, 1, tint);
  c.rect(3, 6, 10, 1, 'steamWhite');
  c.set(1, 4, tint);
  c.set(14, 4, tint);
  if (phase === 1) c.rect(5, 2, 6, 1, tint);
  if (phase === 2) {
    c.rect(6, 0, 10, 1, tint);
    c.set(7, 7, 'steamWhite');
  }
  return c.toImage();
}

function petal1() {
  const c = new CanvasV2(8, 8);
  c.ellipse(4, 4, 2, 2, 'blossomPale');
  c.rect(2, 3, 3, 2, 'paperPink');
  c.set(4, 2, 'sakura');
  c.set(1, 5, 'rosewood');
  c.set(6, 5, 'sakura');
  return c.toImage();
}

function leaf(frame) {
  const c = new CanvasV2(10, 10);
  const body = frame === 0 ? 'bambooMid' : 'mossDeep';
  const edge = frame === 0 ? 'sproutLight' : 'bambooMid';
  c.ellipse(4, 5, 3, 2, body);
  c.set(1, 6, edge);
  c.set(8, 4, edge);
  c.set(4, 3, edge);
  if (frame === 1) {
    c.set(2, 7, edge);
    c.set(6, 7, edge);
  }
  return c.toImage();
}

function snow(frame) {
  const c = new CanvasV2(8, 8);
  c.set(4, 1, 'steamWhite');
  c.set(4, 2, 'pebbleLight');
  c.set(3, 3, 'steamWhite');
  c.set(4, 3, 'steamWhite');
  c.set(5, 3, 'steamWhite');
  c.set(4, 4, 'steamWhite');
  c.set(3, 5, 'pebbleLight');
  c.set(5, 5, 'pebbleLight');
  if (frame === 1) {
    c.set(2, 3, 'steamWhite');
    c.set(6, 3, 'steamWhite');
    c.set(4, 6, 'steamWhite');
  }
  return c.toImage();
}

function firefly(frame) {
  const c = new CanvasV2(8, 8);
  const glow = frame === 0 ? 'lanternYellow' : 'brothGold';
  c.set(3, 3, glow);
  c.set(4, 3, 'steamWhite');
  c.set(3, 4, 'steamWhite');
  c.set(4, 4, glow);
  c.set(2, 2, 'pebbleLight');
  if (frame === 1) {
    c.set(5, 2, glow);
    c.set(4, 5, glow);
  }
  return c.toImage();
}

function sparkle(frame) {
  const c = new CanvasV2(12, 12);
  const tint = frame === 0 ? 'steamWhite' : 'blossomPale';
  c.set(6, 0, tint);
  c.set(6, 11, tint);
  c.set(0, 6, tint);
  c.set(11, 6, tint);
  c.rect(6, 3, 1, 6, tint);
  c.rect(5, 3, 3, 1, tint);
  c.set(6, 6, 'paperPink');
  if (frame === 1) {
    c.set(2, 2, tint);
    c.set(9, 9, tint);
  }
  return c.toImage();
}

/** NN-A2.5: 12 new weather/seasonal FX frames, appended after all A2.4 rows. */
export const WEATHER_A2_SPECS = [
  ['fx/rain_ripple_0', 16, 8],
  ['fx/rain_ripple_1', 16, 8],
  ['fx/rain_ripple_2', 16, 8],
  ['fx/petal_1', 8, 8],
  ['fx/leaf_0', 10, 10],
  ['fx/leaf_1', 10, 10],
  ['fx/snow_0', 8, 8],
  ['fx/snow_1', 8, 8],
  ['fx/firefly_0', 8, 8],
  ['fx/firefly_1', 8, 8],
  ['fx/sparkle_0', 12, 12],
  ['fx/sparkle_1', 12, 12],
];

export function weatherFrames() {
  return [
    { key: 'fx/rain_drop', image: rainDrop() },
    { key: 'fx/petal_0', image: petal() },
    { key: 'fx/rain_ripple_0', image: ripple(0) },
    { key: 'fx/rain_ripple_1', image: ripple(1) },
    { key: 'fx/rain_ripple_2', image: ripple(2) },
    { key: 'fx/petal_1', image: petal1() },
    { key: 'fx/leaf_0', image: leaf(0) },
    { key: 'fx/leaf_1', image: leaf(1) },
    { key: 'fx/snow_0', image: snow(0) },
    { key: 'fx/snow_1', image: snow(1) },
    { key: 'fx/firefly_0', image: firefly(0) },
    { key: 'fx/firefly_1', image: firefly(1) },
    { key: 'fx/sparkle_0', image: sparkle(0) },
    { key: 'fx/sparkle_1', image: sparkle(1) },
  ];
}
