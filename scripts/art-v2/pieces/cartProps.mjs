// Cart props: 11 grounded 1px-ink-outlined pieces in the art-v2 48-colour palette.
// Each prop has a base/contact edge at its bottom row so nothing floats.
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

function counter() {
  const c = new CanvasV2(32, 32);
  c.rect(1, 4, 30, 26, 'woodMid');
  c.rect(1, 4, 30, 3, 'cream'); // lacquer counter lip
  c.rect(2, 3, 28, 1, 'parchment');
  c.rect(2, 7, 28, 1, 'woodDark');
  for (const x of [3, 12, 21]) c.rect(x, 9, 1, 19, 'woodDark');
  c.rect(4, 25, 24, 2, 'woodLight');
  c.rect(6, 28, 20, 2, 'woodUmber');
  c.rect(14, 11, 4, 4, 'brothGold'); // shop crest
  c.set(16, 12, 'ink');
  return outline(c).toImage();
}

function stove() {
  const c = new CanvasV2(32, 48);
  c.rect(3, 27, 26, 19, 'slate'); // cast-iron hearth
  c.rect(4, 28, 24, 2, 'stone');
  c.rect(5, 11, 22, 15, 'shadowSlate'); // cauldron body
  c.ellipse(16, 12, 12, 4, 'stone');
  c.ellipse(16, 11, 10, 3, 'woodUmber');
  c.ellipse(16, 11, 8, 2, 'brothGold');
  c.rect(12, 6, 2, 4, 'steamWhite');
  c.rect(18, 4, 2, 5, 'steamWhite');
  c.rect(10, 34, 12, 9, 'ink'); // firebox
  c.rect(11, 35, 10, 7, 'misoOrange');
  c.rect(13, 37, 6, 4, 'brothGold');
  c.rect(15, 39, 2, 2, 'glowPale');
  c.rect(5, 44, 22, 2, 'woodDark');
  return outline(c).toImage();
}

function stool() {
  const c = new CanvasV2(32, 32);
  c.ellipse(16, 12, 12, 4, 'woodLight'); // curved cushion seat
  c.rect(4, 12, 24, 4, 'woodMid');
  c.rect(7, 9, 18, 2, 'tatami');
  c.rect(8, 16, 3, 14, 'woodDark');
  c.rect(21, 16, 3, 14, 'woodDark');
  c.rect(11, 20, 10, 2, 'woodMid'); // turned crossbar
  c.rect(7, 29, 5, 2, 'woodUmber');
  c.rect(20, 29, 5, 2, 'woodUmber');
  return outline(c).toImage();
}

function table() {
  const c = new CanvasV2(32, 32);
  c.rect(2, 9, 28, 5, 'woodLight');
  c.rect(3, 8, 26, 1, 'parchment');
  c.rect(4, 14, 24, 2, 'woodDark');
  c.rect(5, 13, 22, 1, 'woodMid');
  c.rect(7, 16, 3, 13, 'woodUmber');
  c.rect(22, 16, 3, 13, 'woodUmber');
  c.rect(10, 27, 12, 2, 'woodDark'); // placemat on the floor shadow
  c.rect(12, 5, 8, 3, 'cream'); // bowl suggests a seated table
  c.rect(13, 4, 6, 1, 'brothGold');
  return outline(c).toImage();
}

function noren() {
  const c = new CanvasV2(32, 48);
  c.rect(1, 2, 30, 3, 'woodDark'); // mounting rod, never floating
  c.rect(1, 2, 30, 1, 'woodLight');
  c.rect(2, 5, 28, 31, 'norenIndigo');
  c.rect(15, 5, 2, 31, 'nightBlue'); // curtain split
  for (const x of [3, 9, 21, 27]) c.rect(x, 5, 1, 31, 'duskPeriwinkle');
  c.rect(3, 36, 11, 2, 'cream'); // bowl crest
  c.ellipse(8, 36, 4, 2, 'cream');
  c.rect(18, 36, 11, 2, 'cream');
  c.ellipse(23, 36, 4, 2, 'cream');
  c.rect(2, 38, 28, 2, 'crimsonDeep');
  c.rect(1, 43, 30, 3, 'woodUmber'); // door sill anchor
  return outline(c).toImage();
}

function sign() {
  const c = new CanvasV2(32, 48);
  c.rect(14, 0, 4, 12, 'woodDark'); // bracket from the eave
  c.rect(4, 11, 24, 21, 'woodMid');
  c.rect(5, 12, 22, 18, 'parchment');
  c.rect(5, 12, 22, 1, 'cream');
  c.rect(8, 15, 16, 2, 'ink'); // painted characters
  c.rect(10, 19, 12, 2, 'crimsonDeep');
  c.rect(9, 24, 14, 2, 'ink');
  c.rect(6, 31, 20, 2, 'woodDark');
  c.rect(15, 33, 2, 12, 'woodUmber'); // post down to ground
  c.rect(10, 44, 12, 2, 'shadowSlate');
  return outline(c).toImage();
}

function wallMenu() {
  const c = new CanvasV2(32, 32);
  c.rect(3, 0, 26, 2, 'woodDark'); // hanging rail
  c.rect(4, 2, 3, 24, 'woodUmber');
  c.rect(25, 2, 3, 24, 'woodUmber');
  for (let i = 0; i < 3; i++) {
    const y = 4 + i * 8;
    c.rect(7, y, 18, 7, 'woodLight');
    c.rect(8, y + 1, 16, 5, 'parchment');
    c.rect(10, y + 2, 12, 1, 'ink');
    c.rect(12, y + 4, 8, 1, 'woodDark');
  }
  c.rect(4, 28, 24, 2, 'woodDark');
  return outline(c).toImage();
}

function plant() {
  const c = new CanvasV2(32, 32);
  c.rect(9, 23, 14, 7, 'tealTile'); // glazed pot
  c.rect(8, 22, 16, 2, 'seafoamGlaze');
  c.rect(11, 29, 10, 1, 'shadowSlate');
  c.rect(15, 13, 2, 10, 'bambooMid'); // stalk
  c.ellipse(16, 12, 10, 7, 'mossDeep');
  c.ellipse(12, 9, 5, 4, 'noriGreen');
  c.ellipse(21, 11, 4, 3, 'bambooMid');
  c.ellipse(13, 7, 2, 2, 'sproutLight');
  c.set(23, 9, 'sproutLight');
  return outline(c).toImage();
}

function register() {
  const c = new CanvasV2(32, 32);
  c.rect(5, 9, 22, 18, 'woodDark'); // brass vintage register
  c.rect(6, 10, 20, 10, 'brothGold');
  c.rect(8, 12, 16, 5, 'parchment');
  c.rect(10, 14, 12, 1, 'ink');
  c.rect(10, 21, 12, 4, 'shadowSlate');
  c.rect(13, 4, 6, 6, 'lanternYellow'); // bell top
  c.rect(14, 3, 4, 1, 'glowPale');
  c.rect(7, 27, 18, 2, 'woodUmber');
  return outline(c).toImage();
}

function chalkboardEasel() {
  const c = new CanvasV2(32, 48);
  c.rect(5, 2, 22, 24, 'woodMid'); // easel frame
  c.rect(7, 4, 18, 19, 'shadowSlate'); // chalkboard
  c.rect(8, 5, 16, 17, 'mossDeep');
  c.rect(10, 8, 12, 1, 'cream'); // specials scribbles
  c.rect(10, 12, 9, 1, 'pebbleLight');
  c.rect(10, 16, 11, 1, 'cream');
  c.rect(14, 26, 4, 19, 'woodDark'); // centre easel leg
  c.rect(15, 30, 2, 14, 'woodMid');
  c.rect(5, 39, 4, 7, 'woodUmber');
  c.rect(23, 39, 4, 7, 'woodUmber');
  c.rect(5, 45, 22, 2, 'woodDark'); // continuous ground-contact foot rail
  return outline(c).toImage();
}

function albumStand() {
  const c = new CanvasV2(32, 32);
  c.rect(4, 20, 24, 4, 'woodDark'); // angled stand base
  c.rect(6, 24, 20, 4, 'woodMid');
  c.rect(8, 28, 16, 2, 'woodUmber');
  c.rect(9, 8, 14, 13, 'parchment'); // open scrapbook leaves
  c.rect(8, 9, 7, 11, 'cream');
  c.rect(17, 9, 7, 11, 'cream');
  c.rect(16, 8, 1, 13, 'woodDark'); // spine
  c.rect(10, 11, 4, 5, 'plumRose'); // pinned cat photos
  c.rect(19, 12, 4, 4, 'duskPeriwinkle');
  c.rect(11, 20, 10, 2, 'woodLight');
  return outline(c).toImage();
}

export function cartPropFrames() {
  return [
    { key: 'prop/counter', image: counter() },
    { key: 'prop/stove', image: stove() },
    { key: 'prop/stool', image: stool() },
    { key: 'prop/table', image: table() },
    { key: 'prop/noren', image: noren() },
    { key: 'prop/sign', image: sign() },
    { key: 'prop/wall_menu', image: wallMenu() },
    { key: 'prop/plant', image: plant() },
    { key: 'prop/register', image: register() },
    { key: 'prop/chalkboard_easel', image: chalkboardEasel() },
    { key: 'prop/album_stand', image: albumStand() },
  ];
}
