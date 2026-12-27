// NN-A2.4: 22 new bubble/bust pairs. One declarative breed table drives both
// sizes so every Album cat + sim coat has a distinct, collectible identity.
// All pixels use PALETTE_V2 tokens and a crisp 1px ink perimeter.
import { CanvasV2 } from '../canvas.mjs';
import { A2_PORTRAIT_IDS } from '../manifestA2.mjs';

// Props/markings can extend past the head silhouette. Recolour every opaque
// perimeter pixel to ink after composition so the outlined categories satisfy
// validate.mjs's outlineShare >= 0.95 (applyOutline only adds an outside ring).
function inkPerimeter(c) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < c.w && y < c.h && c.at(x, y)[3] !== 0;
  const ring = [];
  const add = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (!solid(x, y)) {
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))
          add.push([x, y]);
        continue;
      }
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))
        ring.push([x, y]);
    }
  for (const [x, y] of add) c.set(x, y, 'ink');
  for (const [x, y] of ring) c.set(x, y, 'ink');
  return c.toImage();
}

// [id, fur, shade, accent, eyes, pattern, ears, prop]
// fur/shade/accent/eyes are palette tokens; pattern/ears/prop select helpers.
export const PORTRAIT_A2_SPECS = [
  ['calico', 'catWhite', 'caramelFur', 'misoOrange', 'ink', 'patches', 'point', 'none'],
  ['siamese', 'warmIvory', 'siameseSeal', 'siameseSeal', 'duskPeriwinkle', 'seal', 'point', 'none'],
  ['ginger', 'tabbyOrange', 'misoOrange', 'caramelFur', 'ink', 'stripes', 'point', 'none'],
  ['tuxedo', 'catBlack', 'charcoalFur', 'catWhite', 'brothGold', 'tuxedo', 'point', 'bowtie'],
  [
    'ragdoll',
    'warmIvory',
    'siameseSeal',
    'lavenderSleep',
    'duskPeriwinkle',
    'seal',
    'round',
    'petal',
  ],
  ['tortie', 'caramelFur', 'catBlack', 'chashuCrust', 'brothGold', 'mosaic', 'point', 'none'],
  ['scottish_fold', 'catGrey', 'slate', 'pebbleLight', 'brothGold', 'plain', 'fold', 'none'],
  ['cow_cat', 'catWhite', 'catBlack', 'sakura', 'ink', 'cow', 'point', 'none'],
  ['cream_bobtail', 'catWhite', 'warmIvory', 'caramelFur', 'ink', 'plain', 'round', 'none'],
  ['sakura', 'catWhite', 'sakura', 'blossomPale', 'rosewood', 'petals', 'point', 'petal'],
  ['koi_calico', 'catWhite', 'chiliRed', 'misoOrange', 'ink', 'koi', 'point', 'none'],
  ['lucky_bobtail', 'brothGold', 'caramelFur', 'lanternYellow', 'ink', 'lucky', 'round', 'coin'],
  [
    'blossom_munchkin',
    'paperPink',
    'sakura',
    'blossomPale',
    'rosewood',
    'petals',
    'round',
    'sakura',
  ],
  [
    'lofi_maine_coon',
    'woodMid',
    'caramelFur',
    'catGrey',
    'brothGold',
    'tufts',
    'tuft',
    'headphones',
  ],
  [
    'hearth_persian',
    'warmIvory',
    'catGrey',
    'pebbleLight',
    'duskPeriwinkle',
    'fluffy',
    'round',
    'none',
  ],
  ['lantern_lynx', 'misoOrange', 'chiliRed', 'brothGold', 'brothGold', 'flame', 'tuft', 'none'],
  ['sir_pounce', 'catGrey', 'slate', 'cream', 'brothGold', 'plain', 'point', 'monocle'],
  ['capt_saba', 'norenIndigo', 'nightBlue', 'seafoamGlaze', 'brothGold', 'plain', 'point', 'cap'],
  ['idol_mikan', 'misoOrange', 'warmIvory', 'blossomPale', 'rosewood', 'star', 'point', 'star'],
  ['mayor_whiskerton', 'catBlack', 'slate', 'cream', 'brothGold', 'tuxedo', 'point', 'tophat'],
  ['kitsune_cat', 'misoOrange', 'catWhite', 'cream', 'ink', 'fox', 'point', 'mask'],
  [
    'master_kuro',
    'charcoalFur',
    'catBlack',
    'brothGold',
    'brothGold',
    'plain',
    'point',
    'headband',
  ],
];

const S = Object.fromEntries(PORTRAIT_A2_SPECS.map((row) => [row[0], row]));

// 24x24 bubble: rounded parchment chat bubble, a 15px head, signature marking.
function bubble(id) {
  const [, fur, shade, accent, eyes, pattern, ears, prop] = S[id];
  const c = new CanvasV2(24, 24);
  c.ellipse(12, 11, 10, 8, 'parchment');
  c.bitmap(8, 17, ['......', '..pp..', '.pp...'], { p: 'parchment' });
  if (ears === 'fold') {
    c.ellipse(6, 7, 3, 2, fur);
    c.ellipse(18, 7, 3, 2, fur);
    c.rect(5, 8, 4, 1, shade);
    c.rect(15, 8, 4, 1, shade);
  } else if (ears === 'round') {
    c.ellipse(6, 7, 3, 3, fur);
    c.ellipse(18, 7, 3, 3, fur);
    c.set(6, 7, accent);
    c.set(18, 7, accent);
  } else if (ears === 'tuft') {
    c.bitmap(6, 4, ['#..#', '##.##'], { '#': fur });
    c.bitmap(16, 4, ['#..#', '##.##'], { '#': fur });
  } else {
    c.bitmap(7, 4, ['#....#', '##..##', '.#..#.'], { '#': fur });
    c.set(8, 6, accent);
    c.set(16, 6, accent);
  }
  c.ellipse(12, 10, 7, 6, fur);
  c.rect(6, 10, 12, 2, fur);
  c.rect(6, 13, 12, 2, shade);
  mark(c, pattern, fur, shade, accent, 12, 10, 7);
  c.rect(9, 10, 2, 2, eyes);
  c.rect(14, 10, 2, 2, eyes);
  c.set(10, 10, 'steamWhite');
  c.set(15, 10, 'steamWhite');
  c.set(12, 13, 'sakura');
  c.set(10, 15, 'blossomPale');
  c.set(15, 15, 'blossomPale');
  propAt(c, prop, 12, 7, 2);
  return inkPerimeter(c);
}

// Shared marking painter for the head disc. cx/cy/radius are size-relative;
// coordinates are derived from them so bubble and bust stay visually related.
function mark(c, kind, fur, shade, accent, cx, cy, r) {
  const u = Math.max(1, Math.floor(r / 4));
  if (kind === 'patches') {
    c.ellipse(cx - u * 2, cy - u, u, u, shade);
    c.ellipse(cx + u * 2, cy + u, u + 1, u, accent);
  } else if (kind === 'seal') {
    c.rect(cx - r + 1, cy - u, r - 1, u + 2, shade);
    c.rect(cx + 1, cy - u, r - 2, u + 2, shade);
  } else if (kind === 'stripes') {
    for (const dx of [-2, 0, 2]) c.rect(cx + dx * u, cy - r + 2, u, u + 1, shade);
  } else if (kind === 'tuxedo') {
    c.rect(cx - u, cy + u, u * 2, r, 'catWhite');
    c.rect(cx - r + 1, cy - u, u + 1, u + 2, 'catWhite');
  } else if (kind === 'mosaic') {
    c.ellipse(cx - u * 2, cy - u, u + 1, u, accent);
    c.ellipse(cx + u * 2, cy + u, u, u + 1, shade);
    c.rect(cx - 1, cy - r + 2, 2, u, shade);
  } else if (kind === 'cow') {
    c.ellipse(cx - u * 2, cy - u, u + 1, u + 1, shade);
    c.ellipse(cx + u * 2, cy + u, u + 1, u, shade);
    c.rect(cx - 1, cy + u, 2, u, 'sakura');
  } else if (kind === 'petals' || kind === 'fluffy') {
    c.ellipse(cx - u * 2, cy - u, u, 1, accent);
    c.ellipse(cx + u * 2, cy - u, u, 1, accent);
    c.ellipse(cx, cy - r + 2, 1, 1, accent);
  } else if (kind === 'koi') {
    c.ellipse(cx - u * 2, cy, u + 1, u, shade);
    c.rect(cx + 1, cy + u, u * 2, u, accent);
  } else if (kind === 'lucky' || kind === 'star') {
    c.rect(cx - u, cy - r + 2, u * 2, u, accent);
    c.set(cx - u * 2, cy + 1, accent);
    c.set(cx + u * 2, cy + 1, accent);
  } else if (kind === 'tufts') {
    c.rect(cx - r + 1, cy - u, 2, u + 3, accent);
    c.rect(cx + r - 2, cy - u, 2, u + 3, accent);
  } else if (kind === 'flame') {
    c.bitmap(cx - 2, cy - r + 1, ['.#.', '###', '.#.'], { '#': shade });
  } else if (kind === 'fox') {
    c.rect(cx - r + 1, cy + u, r - 1, u + 2, 'catWhite');
    c.set(cx + r - 2, cy + u + 1, 'catWhite');
  } else {
    // plain: a small forehead tick keeps fur from reading as a blank disc.
    c.rect(cx - 1, cy - r + 2, 2, 1, shade);
  }
}

function propAt(c, prop, cx, cy, s) {
  if (prop === 'none') return;
  if (prop === 'bowtie') {
    c.rect(cx - 2 * s, cy + 4 * s, 2 * s, 2 * s, 'crimsonDeep');
    c.rect(cx, cy + 4 * s, 2 * s, 2 * s, 'crimsonDeep');
    c.set(cx, cy + 4 * s, 'brothGold');
  } else if (prop === 'petal' || prop === 'sakura') {
    c.set(cx - 3 * s, cy - s, 'sakura');
    c.set(cx + 3 * s, cy, 'blossomPale');
    c.set(cx + 2 * s, cy - 2 * s, 'sakura');
  } else if (prop === 'coin') {
    c.ellipse(cx, cy + 4 * s, 2 * s, 2 * s, 'brothGold');
    c.set(cx, cy + 4 * s, 'woodDark');
  } else if (prop === 'headphones') {
    c.rect(cx - 7 * s, cy, 2 * s, 4 * s, 'nightBlue');
    c.rect(cx + 5 * s, cy, 2 * s, 4 * s, 'nightBlue');
    c.rect(cx - 7 * s, cy - 2 * s, 12 * s, s, 'slate');
  } else if (prop === 'monocle') {
    c.ellipse(cx + 2 * s, cy + 1 * s, 2 * s, 2 * s, 'brothGold');
    c.rect(cx + 3 * s, cy + 3 * s, s, 3 * s, 'brothGold');
  } else if (prop === 'cap') {
    c.rect(cx - 7 * s, cy - 5 * s, 14 * s, 2 * s, 'nightBlue');
    c.rect(cx - 5 * s, cy - 7 * s, 10 * s, 2 * s, 'norenIndigo');
    c.set(cx, cy - 7 * s, 'brothGold');
  } else if (prop === 'star') {
    c.bitmap(cx - 2 * s, cy - 5 * s, ['.#.', '###', '.#.'], { '#': 'glowPale' });
  } else if (prop === 'tophat') {
    c.rect(cx - 5 * s, cy - 8 * s, 10 * s, 5 * s, 'catBlack');
    c.rect(cx - 7 * s, cy - 3 * s, 14 * s, s, 'catBlack');
    c.rect(cx - 5 * s, cy - 2 * s, 10 * s, s, 'crimsonDeep');
  } else if (prop === 'mask') {
    c.rect(cx - 6 * s, cy, 4 * s, 2 * s, 'catWhite');
    c.rect(cx + 2 * s, cy, 4 * s, 2 * s, 'catWhite');
    c.set(cx - 5 * s, cy + 1 * s, 'crimsonDeep');
    c.set(cx + 4 * s, cy + 1 * s, 'crimsonDeep');
  } else if (prop === 'headband') {
    c.rect(cx - 7 * s, cy - 3 * s, 14 * s, 2 * s, 'crimsonDeep');
    c.set(cx, cy - 3 * s, 'brothGold');
  }
}

// 48x48 sticker bust: framed album card with a large head and a shoulder
// bib; the same markings/props are painted at 2x relative to the bubble.
function bust(id) {
  const [, fur, shade, accent, eyes, pattern, ears, prop] = S[id];
  const c = new CanvasV2(48, 48);
  c.rect(2, 2, 44, 44, 'parchment');
  c.rect(3, 3, 42, 42, 'cream');
  c.rect(4, 39, 40, 5, accent);
  c.ellipse(24, 40, 16, 5, 'norenIndigo');
  c.ellipse(24, 37, 13, 9, fur);
  c.rect(12, 37, 24, 6, shade);
  c.rect(17, 38, 14, 4, 'catWhite');
  c.rect(20, 40, 8, 2, 'seafoamGlaze');
  if (ears === 'fold') {
    c.ellipse(12, 12, 5, 3, fur);
    c.ellipse(36, 12, 5, 3, fur);
    c.rect(10, 13, 7, 2, shade);
    c.rect(31, 13, 7, 2, shade);
  } else if (ears === 'round') {
    c.ellipse(13, 11, 5, 5, fur);
    c.ellipse(35, 11, 5, 5, fur);
    c.ellipse(13, 11, 2, 2, accent);
    c.ellipse(35, 11, 2, 2, accent);
  } else if (ears === 'tuft') {
    c.bitmap(12, 5, ['#..#', '##.##', '.####.'], { '#': fur });
    c.bitmap(30, 5, ['#..#', '##.##', '.####.'], { '#': fur });
  } else {
    c.bitmap(12, 5, ['#......#', '##....##', '.##..##.', '..#..#..'], { '#': fur });
    c.rect(14, 9, 3, 4, accent);
    c.rect(31, 9, 3, 4, accent);
  }
  c.ellipse(24, 22, 14, 12, fur);
  c.rect(11, 22, 26, 4, fur);
  c.rect(11, 29, 26, 4, shade);
  mark(c, pattern, fur, shade, accent, 24, 22, 14);
  c.rect(16, 20, 5, 7, eyes);
  c.rect(27, 20, 5, 7, eyes);
  c.set(17, 20, 'steamWhite');
  c.set(28, 20, 'steamWhite');
  c.rect(21, 29, 6, 4, 'catWhite');
  c.set(24, 29, 'sakura');
  c.set(16, 34, 'blossomPale');
  c.set(32, 34, 'blossomPale');
  propAt(c, prop, 24, 13, 2);
  return inkPerimeter(c);
}

// Fail fast if the pixel table and manifest table drift apart.
if (
  PORTRAIT_A2_SPECS.length !== A2_PORTRAIT_IDS.length ||
  PORTRAIT_A2_SPECS.some((spec, i) => spec[0] !== A2_PORTRAIT_IDS[i])
)
  throw new Error('PORTRAIT_A2_SPECS ids must match A2_PORTRAIT_IDS in order');

export function portraitA2Frames() {
  const out = [];
  for (const [id] of PORTRAIT_A2_SPECS) {
    out.push({ key: `portrait/bubble_${id}`, image: bubble(id) });
    out.push({ key: `portrait/bust_${id}`, image: bust(id) });
  }
  return out;
}
