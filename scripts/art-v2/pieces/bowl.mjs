// Tonkotsu bowl: 64x64 counter hero, 24x20 world/table variant.
import { CanvasV2 } from '../canvas.mjs';

function outline(c) {
  // Recolour the outermost opaque ring to ink, then add a 1px ring outside it.
  const edge = [];
  const solid = (x, y) => x >= 0 && y >= 0 && x < c.w && y < c.h && c.at(x, y)[3] !== 0;
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (!solid(x, y)) continue;
      if (
        x === 0 ||
        y === 0 ||
        x === c.w - 1 ||
        y === c.h - 1 ||
        !solid(x - 1, y) ||
        !solid(x + 1, y) ||
        !solid(x, y - 1) ||
        !solid(x, y + 1)
      )
        edge.push([x, y]);
    }
  for (const [x, y] of edge) c.set(x, y, 'ink');
  const add = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))
        add.push([x, y]);
    }
  for (const [x, y] of add) c.set(x, y, 'ink');
  return c;
}

function contents(c, scale) {
  const u = (n) => Math.round(n * scale);
  // Appetizing stacked layers: glossy broth, noodle nest, two chashu slices,
  // soft-boiled egg, a nori sheet and scattered scallion. Flat, no AA.
  c.ellipse(u(32), u(23), u(19), u(6), 'brothGold');
  c.ellipse(u(32), u(22), u(16), u(4), 'parchment');
  c.ellipse(u(31), u(21), u(12), u(3), 'warmIvory');
  for (let i = 0; i < 5; i++) {
    const x = u(20 + i * 6);
    c.rect(x, u(20) + (i % 2), u(3), u(1), 'cream');
    c.rect(x + u(1), u(21) + (i % 2), u(1), u(1), 'brothGold');
  }
  c.ellipse(u(24), u(21), u(4), u(2), 'chashuCrust');
  c.ellipse(u(24), u(20), u(3), u(1), 'caramelFur');
  c.rect(u(21), u(19), u(2), u(1), 'cream');
  c.ellipse(u(28), u(25), u(3), u(1), 'chashuCrust');
  c.ellipse(u(41), u(22), u(3), u(2), 'cream');
  c.set(u(41), u(22), 'brothGold');
  c.rect(u(30), u(17), u(3), u(2), 'noriGreen');
  c.rect(u(31), u(18), u(1), u(1), 'mossDeep');
  c.rect(u(17), u(20), u(2), u(2), 'scallion');
  c.rect(u(47), u(24), u(2), u(2), 'scallion');
  c.set(u(18), u(20), 'sproutLight');
  c.set(u(35), u(24), 'scallion');
}

function bowl64() {
  const c = new CanvasV2(64, 64);
  // Body: a wide ceramic bowl with hard 3-tone shading.
  c.ellipse(32, 46, 22, 14, 'catWhite');
  c.rect(10, 26, 44, 19, 'catWhite');
  c.rect(10, 26, 44, 2, 'steamWhite');
  c.rect(50, 28, 4, 16, 'stone');
  c.rect(12, 43, 40, 3, 'catGrey');
  // Rim
  c.ellipse(32, 25, 23, 7, 'catWhite');
  c.ellipse(32, 24, 20, 5, 'woodDark');
  c.ellipse(32, 24, 19, 4, 'shoyuDark');
  contents(c, 1);
  // Decorative band and foot.
  c.rect(18, 42, 28, 2, 'chiliRed');
  c.rect(19, 43, 26, 1, 'crimsonDeep');
  c.rect(25, 58, 14, 2, 'catGrey');
  c.rect(27, 60, 10, 1, 'stone');
  return outline(c).toImage();
}

function bowl24() {
  const c = new CanvasV2(24, 20);
  c.ellipse(12, 14, 9, 5, 'catWhite');
  c.rect(3, 7, 18, 7, 'catWhite');
  c.rect(3, 7, 18, 1, 'steamWhite');
  c.rect(19, 8, 2, 5, 'stone');
  c.ellipse(12, 7, 9, 3, 'catWhite');
  c.ellipse(12, 7, 7, 2, 'shoyuDark');
  contents(c, 0.34);
  c.rect(7, 14, 10, 1, 'chiliRed');
  c.rect(9, 18, 6, 1, 'catGrey');
  return outline(c).toImage();
}

export function bowlFrames() {
  return [
    { key: 'food/bowl_tonkotsu_counter', image: bowl64() },
    { key: 'food/bowl_tonkotsu_table', image: bowl24() },
  ];
}
