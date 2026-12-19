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

export function weatherFrames() {
  return [
    { key: 'fx/rain_drop', image: rainDrop() },
    { key: 'fx/petal_0', image: petal() },
  ];
}
