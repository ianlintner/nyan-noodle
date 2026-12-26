// NN-A2.1 remodel colourways: wall/eave accent swatches plus a hanging noren.
// Themes are palette-swapped variants of the same silhouette so players can
// recognise the remodel at a glance. All pixels come from PALETTE_V2.
import { CanvasV2 } from '../canvas.mjs';
import { REMODEL_THEME_IDS } from '../manifestA2.mjs';

// Exact key suffixes are pinned by NN-A2.1; the stylebook's display name for
// golden_hall is "Golden Lantern Hall".
export const REMODEL_THEMES = REMODEL_THEME_IDS;

const THEME = {
  warm_cedar: {
    base: 'woodMid',
    accent: 'caramelFur',
    trim: 'woodDark',
    glow: 'lanternYellow',
    cloth: 'shoyuDark',
    seal: 'cream',
  },
  sakura_teahouse: {
    base: 'paperPink',
    accent: 'sakura',
    trim: 'rosewood',
    glow: 'blossomPale',
    cloth: 'plumRose',
    seal: 'cream',
  },
  midnight_izakaya: {
    base: 'nightBlue',
    accent: 'norenIndigo',
    trim: 'shadowSlate',
    glow: 'lavenderSleep',
    cloth: 'duskPeriwinkle',
    seal: 'pebbleLight',
  },
  golden_hall: {
    base: 'brothGold',
    accent: 'misoOrange',
    trim: 'woodDark',
    glow: 'glowPale',
    cloth: 'crimsonDeep',
    seal: 'cream',
  },
};

function remodelWall(theme) {
  const p = THEME[theme];
  const c = new CanvasV2(32, 32);
  c.rect(0, 0, 32, 32, p.base);
  // Accent plaster panel framed by timber.
  c.rect(3, 4, 26, 24, p.trim);
  c.rect(4, 5, 24, 22, p.accent);
  c.rect(5, 6, 22, 20, p.base);
  for (let x = 5; x < 27; x += 6) c.rect(x, 6, 1, 20, p.trim);
  for (let y = 6; y < 26; y += 6) c.rect(5, y, 22, 1, p.trim);
  c.rect(13, 13, 6, 6, p.glow);
  c.rect(15, 15, 2, 2, p.seal);
  c.rect(0, 0, 32, 2, p.trim);
  c.rect(0, 30, 32, 2, p.trim);
  return c.toImage();
}

function remodelEave(theme) {
  const p = THEME[theme];
  const c = new CanvasV2(32, 32);
  c.rect(0, 0, 32, 32, p.trim);
  for (let x = -2; x < 32; x += 8) {
    c.rect(x + 1, 0, 6, 25, p.accent);
    c.rect(x + 2, 0, 4, 24, p.base);
    c.rect(x + 3, 1, 2, 23, p.glow);
  }
  c.rect(0, 25, 32, 3, p.cloth);
  c.rect(0, 28, 32, 4, p.trim);
  c.rect(0, 30, 32, 1, p.base);
  return c.toImage();
}

function remodelNoren(theme) {
  const p = THEME[theme];
  const c = new CanvasV2(32, 48);
  // Hanging bar and three split cloth panels. The entire silhouette is
  // outlined in ink so outlineShare >= 0.95 for this 'prop' category.
  c.rect(1, 1, 30, 4, 'ink');
  c.rect(2, 2, 28, 1, p.trim);
  c.rect(2, 5, 28, 41, 'ink');
  c.rect(3, 6, 26, 39, p.cloth);
  c.rect(3, 6, 26, 2, p.trim);
  c.rect(4, 9, 6, 35, p.base);
  c.rect(12, 9, 6, 35, p.accent);
  c.rect(20, 9, 6, 35, p.base);
  c.rect(14, 18, 4, 10, p.glow);
  c.rect(15, 20, 2, 5, p.seal);
  // Slits separating the panels run down from the lower edge.
  for (const x of [11, 19]) c.rect(x, 30, 1, 15, 'ink');
  return c.toImage();
}

/** All 12 A2.1 remodel frames: 8 wall/eave tiles then 4 doorway noren props. */
export function remodelSkinFrames() {
  const out = [];
  for (const theme of REMODEL_THEMES) {
    out.push({ key: `tile/remodel_${theme}_wall`, image: remodelWall(theme) });
    out.push({ key: `tile/remodel_${theme}_eave`, image: remodelEave(theme) });
  }
  for (const theme of REMODEL_THEMES)
    out.push({ key: `prop/remodel_${theme}_noren`, image: remodelNoren(theme) });
  return out;
}
