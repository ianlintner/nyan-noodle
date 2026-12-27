// NN-A2.4: 22 new bubble/bust pairs. One declarative breed table drives both
// sizes so every Album cat + sim coat has a distinct, collectible identity.
// All pixels use PALETTE_V2 tokens and a crisp 1px ink perimeter.
import { CanvasV2 } from '../canvas.mjs';
import { A2_PORTRAIT_IDS } from '../manifestA2.mjs';

// Shared by all NN-A2.4 outlined builders. A crisp 1px perimeter means the
// outermost OPAQUE ring only: adding an extra ring outside it makes a 2px
// border. Props are drawn inset so none of this ring clips at the canvas edge.
export function inkOutlineA2(c) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < c.w && y < c.h && c.at(x, y)[3] !== 0;
  const ring = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++)
      if (
        solid(x, y) &&
        (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))
      )
        ring.push([x, y]);
  for (const [x, y] of ring) c.set(x, y, 'ink');
  return c;
}

const inkPerimeter = (c) => inkOutlineA2(c).toImage();

// Probe helpers used by uiA2.test.mjs to guard the whole prop/stamp class.
export function clippedEdgePixels(c) {
  let n = 0;
  for (let x = 0; x < c.w; x++) for (const y of [0, c.h - 1]) if (c.at(x, y)[3] !== 0) n++;
  for (let y = 1; y < c.h - 1; y++) for (const x of [0, c.w - 1]) if (c.at(x, y)[3] !== 0) n++;
  return n;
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
  [
    'sir_pounce',
    'warmIvory',
    'siameseSeal',
    'lavenderSleep',
    'duskPeriwinkle',
    'seal',
    'point',
    'notebook',
  ],
  [
    'capt_saba',
    'tabbyOrange',
    'misoOrange',
    'seafoamGlaze',
    'brothGold',
    'stripes',
    'point',
    'cap',
  ],
  [
    'idol_mikan',
    'misoOrange',
    'warmIvory',
    'blossomPale',
    'rosewood',
    'star',
    'point',
    'star_scarf',
  ],
  ['mayor_whiskerton', 'catBlack', 'slate', 'cream', 'brothGold', 'tuxedo', 'point', 'tophat'],
  ['kitsune_cat', 'misoOrange', 'catWhite', 'cream', 'ink', 'fox', 'point', 'mask'],
  [
    'master_kuro',
    'charcoalFur',
    'catBlack',
    'brothGold',
    'brothGold',
    'chefcoat',
    'point',
    'chefhat',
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
  propBackAt(c, prop, 12, 4, 1);
  propFrontAt(c, prop, 12, 4, 1);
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
  } else if (kind === 'chefcoat') {
    c.rect(cx - r + 1, cy + u, r * 2 - 2, r, 'catWhite');
    c.rect(cx - 1, cy + u, 2, r, 'cream');
    c.set(cx - u, cy + u + 1, 'slate');
    c.set(cx + u, cy + u + 1, 'slate');
  } else {
    // plain: a small forehead tick keeps fur from reading as a blank disc.
    c.rect(cx - 1, cy - r + 2, 2, 1, shade);
  }
}

// Props are scaled from the canvas size, never from a fixed literal, so both
// 24x24 bubbles and 48x48 busts hold the complete signature silhouette inside
// the frame. `top` is the ear crown row. Back props are painted BEFORE ears and
// head so they can never crop an ear; headwear is painted afterwards in the
// rows strictly above the ear crowns.
const HEADWEAR = new Set(['cap', 'tophat', 'chefhat']);

function propBackAt(c, prop, cx, top, s) {
  if (prop !== 'none' && !HEADWEAR.has(prop)) drawProp(c, prop, cx, top, s);
}

function propFrontAt(c, prop, cx, _top, s) {
  if (HEADWEAR.has(prop)) drawProp(c, prop, cx, 0, s);
}

function drawProp(c, prop, cx, top, s) {
  const set = (x, y, t) => c.set(x, y, t);
  const rect = (x, y, w, h, t) => c.rect(x, y, w, h, t);
  if (top === 0) {
    // Headwear occupies rows 1..4*s, inside x=[cx-3s, cx+3s], so it neither
    // touches the canvas edge nor the ear bitmaps at x<=17 / x>=31 (bust) or
    // x<=7 / x>=17 (bubble).
    if (prop === 'cap') {
      rect(cx - 3 * s, 1, 6 * s, 2, 'norenIndigo');
      rect(cx - 3 * s, 3, 6 * s, 1, 'nightBlue');
      set(cx, 1, 'brothGold');
    } else if (prop === 'tophat') {
      rect(cx - 3 * s, 1, 6 * s, 2, 'catBlack');
      rect(cx - 3 * s, 3, 6 * s, 1, 'crimsonDeep');
    } else if (prop === 'chefhat') {
      rect(cx - 3 * s, 1, 6 * s, 2, 'steamWhite');
      rect(cx - 2 * s, 2, 2 * s, 1, 'cream');
      rect(cx - 3 * s, 3, 6 * s, 1, 'catWhite');
    }
    return;
  }
  if (prop === 'bowtie') {
    rect(cx - 2 * s, top + 4 * s, 2 * s, 2 * s, 'crimsonDeep');
    rect(cx, top + 4 * s, 2 * s, 2 * s, 'crimsonDeep');
    set(cx, top + 4 * s, 'brothGold');
  } else if (prop === 'petal' || prop === 'sakura') {
    set(cx - 3 * s, top + s, 'sakura');
    set(cx + 3 * s, top + 2 * s, 'blossomPale');
    set(cx + 2 * s, top, 'sakura');
  } else if (prop === 'coin') {
    c.ellipse(cx, top + 4 * s, 2 * s, 2 * s, 'brothGold');
    set(cx, top + 4 * s, 'woodDark');
  } else if (prop === 'headphones') {
    const half = 5 * s;
    rect(cx - half - s, top + 2 * s, s, 4 * s, 'nightBlue');
    rect(cx + half, top + 2 * s, s, 4 * s, 'nightBlue');
    rect(cx - half - s, top + s, 2 * half + 2 * s, s, 'slate');
  } else if (prop === 'monocle') {
    c.ellipse(cx + 2 * s, top + 4 * s, 2 * s, 2 * s, 'brothGold');
    rect(cx + 3 * s, top + 6 * s, s, 2 * s, 'brothGold');
  } else if (prop === 'notebook') {
    // Sir Pounce-a-Lot: Ragdoll seal points, monocle and notebook (stylebook
    // 01-game-design.md:173). The notebook is held at the chin, well below
    // the ears, so it never crops the ear silhouette.
    c.ellipse(cx + s, top + 6 * s, s, s, 'brothGold');
    rect(cx + s, top + 7 * s, s, 2 * s, 'brothGold');
    rect(cx, top + 7 * s, 4 * s, 4 * s, 'norenIndigo');
    rect(cx + s, top + 8 * s, 2 * s, 1, 'parchment');
    rect(cx + s, top + 10 * s, 2 * s, 1, 'parchment');
  } else if (prop === 'star' || prop === 'star_scarf') {
    // The star pin sits above the crown but BELOW the ear tips, drawn before
    // ears so an ear is never replaced by a pin pixel.
    c.bitmap(cx - 2 * s, top + s, ['.#.', '###', '.#.'], { '#': 'glowPale' });
    if (prop === 'star_scarf') {
      rect(cx - 3 * s, top + 7 * s, 2 * s, 2 * s, 'crimsonDeep');
      rect(cx + s, top + 7 * s, 2 * s, 2 * s, 'crimsonDeep');
      rect(cx - s, top + 8 * s, 2 * s, s, 'rosewood');
    }
  } else if (prop === 'mask') {
    rect(cx - 5 * s, top + 3 * s, 4 * s, 2 * s, 'catWhite');
    rect(cx + s, top + 3 * s, 4 * s, 2 * s, 'catWhite');
    set(cx - 4 * s, top + 4 * s, 'crimsonDeep');
    set(cx + 3 * s, top + 4 * s, 'crimsonDeep');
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
  propBackAt(c, prop, 24, 5, 2);
  propFrontAt(c, prop, 24, 5, 2);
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
