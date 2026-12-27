// NN-A2.4: 22 new bubble/bust pairs. One declarative breed table drives both
// sizes so every Album cat + sim coat has a distinct, collectible identity.
// All pixels use PALETTE_V2 tokens and a crisp 1px ink perimeter.
import { CanvasV2 } from '../canvas.mjs';
import { A2_PORTRAIT_IDS } from '../manifestA2.mjs';

// Shared by all NN-A2.4 outlined builders. A crisp 1px perimeter means the
// outermost OPAQUE ring only: every opaque pixel with a transparent 4-neighbour
// becomes ink. No exterior ring is added, so a 1px border can never double up.
// Callers keep their art inset from the canvas edge, so nothing clips.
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
// prettier-ignore
export const PORTRAIT_A2_SPECS = [
  ['calico', 'catWhite', 'caramelFur', 'misoOrange', 'ink', 'patches', 'point', 'none'],
  ['siamese', 'warmIvory', 'siameseSeal', 'siameseSeal', 'duskPeriwinkle', 'seal', 'point', 'none'],
  ['ginger', 'tabbyOrange', 'misoOrange', 'caramelFur', 'ink', 'stripes', 'point', 'none'],
  ['tuxedo', 'catBlack', 'charcoalFur', 'catWhite', 'brothGold', 'tuxedo', 'point', 'bowtie'],
  ['ragdoll', 'warmIvory', 'siameseSeal', 'lavenderSleep', 'duskPeriwinkle', 'seal', 'round', 'petal'],
  ['tortie', 'caramelFur', 'catBlack', 'chashuCrust', 'brothGold', 'mosaic', 'point', 'none'],
  ['scottish_fold', 'catGrey', 'slate', 'pebbleLight', 'brothGold', 'plain', 'fold', 'none'],
  ['cow_cat', 'catWhite', 'catBlack', 'sakura', 'ink', 'cow', 'point', 'none'],
  ['cream_bobtail', 'catWhite', 'warmIvory', 'caramelFur', 'ink', 'plain', 'round', 'none'],
  ['sakura', 'catWhite', 'sakura', 'blossomPale', 'rosewood', 'petals', 'point', 'petal'],
  ['koi_calico', 'catWhite', 'chiliRed', 'misoOrange', 'ink', 'koi', 'point', 'none'],
  ['lucky_bobtail', 'brothGold', 'caramelFur', 'lanternYellow', 'ink', 'lucky', 'round', 'coin'],
  ['blossom_munchkin', 'paperPink', 'sakura', 'blossomPale', 'rosewood', 'petals', 'round', 'sakura'],
  ['lofi_maine_coon', 'woodMid', 'caramelFur', 'catGrey', 'brothGold', 'tufts', 'tuft', 'headphones'],
  ['hearth_persian', 'warmIvory', 'catGrey', 'pebbleLight', 'duskPeriwinkle', 'fluffy', 'round', 'none'],
  ['lantern_lynx', 'misoOrange', 'chiliRed', 'brothGold', 'brothGold', 'flame', 'tuft', 'none'],
  ['sir_pounce', 'warmIvory', 'siameseSeal', 'lavenderSleep', 'duskPeriwinkle', 'seal', 'point', 'pounce'],
  ['capt_saba', 'tabbyOrange', 'misoOrange', 'seafoamGlaze', 'brothGold', 'stripes', 'point', 'cap'],
  ['idol_mikan', 'misoOrange', 'warmIvory', 'blossomPale', 'rosewood', 'star', 'point', 'star_scarf'],
  ['mayor_whiskerton', 'catBlack', 'slate', 'cream', 'brothGold', 'tuxedo', 'point', 'tophat'],
  ['kitsune_cat', 'misoOrange', 'catWhite', 'cream', 'ink', 'fox', 'point', 'mask'],
  ['master_kuro', 'charcoalFur', 'catBlack', 'brothGold', 'brothGold', 'chefcoat', 'point', 'chefhat'],
];

const S = Object.fromEntries(PORTRAIT_A2_SPECS.map((row) => [row[0], row]));

// One geometry table drives both canvases so a prop sits at the same anatomical
// landmark in the 24x24 bubble and the 48x48 bust. `o` is the vertical origin
// of the head (the middle of the eye band) and `s` the pixel scale.
// crown = head top row, neck = chin row, earTop = ear crown row.
// prettier-ignore
const GEO = {
  bubble: { w: 24, h: 24, cx: 12, o: 10, s: 1, crown: 4, neck: 13, earTop: 4, headRx: 7, headRy: 6 },
  bust: { w: 48, h: 48, cx: 24, o: 22, s: 2, crown: 10, neck: 29, earTop: 5, headRx: 14, headRy: 12 },
};

// Draw the two eye blocks and return their rectangles, so tests and prop code
// can guarantee nothing painted afterwards ever lands on them.
function eyesAt(c, g, eyes) {
  const { cx, o } = g;
  if (g.w === 24) {
    c.rect(cx - 3, o, 2, 2, eyes);
    c.rect(cx + 2, o, 2, 2, eyes);
    c.set(cx - 2, o, 'steamWhite');
    c.set(cx + 3, o, 'steamWhite');
  } else {
    c.rect(cx - 8, o - 2, 5, 7, eyes);
    c.rect(cx + 3, o - 2, 5, 7, eyes);
    c.set(cx - 7, o - 2, 'steamWhite');
    c.set(cx + 4, o - 2, 'steamWhite');
  }
}

// 24x24 bubble: rounded parchment chat bubble, a 15px head, signature marking.
function bubble(id) {
  const [, fur, shade, accent, eyes, pattern, ears, prop] = S[id];
  const g = GEO.bubble;
  const c = new CanvasV2(g.w, g.h);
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
  eyesAt(c, g, eyes);
  c.set(12, 13, 'sakura');
  c.set(10, 15, 'blossomPale');
  c.set(15, 15, 'blossomPale');
  propBack(c, prop, g);
  propFront(c, prop, g);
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
    c.rect(cx - 1, cy - r + 2, 2, 1, shade);
  }
}

// Props are anchored to the shared geometry table, never to a fixed literal:
//  - headwear starts at the ear-top row and is drawn AFTER the head, in the
//    rows strictly above the ear silhouette, so it never crops an ear and
//    never reaches the canvas edge (the top row stays transparent).
//  - face accessories (monocle, mask, headphones) are drawn BEFORE the eyes,
//    which are painted last, so they can never erase an eye pixel.
//  - neck and hand props sit strictly BELOW the muzzle, on the neck/bib rows.
const HEADWEAR = new Set(['cap', 'tophat', 'chefhat', 'snood']);
const FACE = new Set(['monocle', 'mask', 'headphones', 'star', 'star_scarf', 'pounce']);

function propBack(c, prop, g) {
  if (prop === 'none') return;
  if (FACE.has(prop)) drawFace(c, prop, g);
  if (!HEADWEAR.has(prop)) drawBody(c, prop, g);
}

function propFront(c, prop, g) {
  if (HEADWEAR.has(prop)) drawHat(c, prop, g);
}

function drawHat(c, prop, g) {
  const { cx, crown, earTop, s } = g;
  const top = earTop; // first row of the ear silhouette
  if (prop === 'cap') {
    // Captain Saba: wide-brimmed rain hat with an indigo crown + gold badge.
    c.rect(cx - 2 * s, top, 4 * s, s, 'norenIndigo');
    c.rect(cx - 3 * s, top + s, 6 * s, s, 'nightBlue');
    c.rect(cx - 4 * s, top + 2 * s, 8 * s, s, 'nightBlue');
    c.set(cx, top + s, 'brothGold');
    c.set(cx - 1, top + s, 'glowPale');
  } else if (prop === 'tophat') {
    // Mayor Whiskerton: tall banded top hat with a wide slate brim so the
    // crown/brim silhouette reads against black fur.
    c.rect(cx - 2 * s, top, 4 * s, 2 * s, 'catBlack');
    c.rect(cx - 1 * s, top, s, s, 'slate');
    c.rect(cx - 2 * s, top + 2 * s, 4 * s, s, 'crimsonDeep');
    c.rect(cx - 4 * s, top + 3 * s, 8 * s, s, 'slate');
  } else if (prop === 'chefhat') {
    // Master Kuro: tall pleated white chef toque with a gold band.
    c.rect(cx - 2 * s, top, 4 * s, 2 * s, 'steamWhite');
    c.rect(cx - 3 * s, top + s, 6 * s, s, 'steamWhite');
    c.rect(cx - 2 * s, top + 2 * s, 4 * s, s, 'catWhite');
    c.rect(cx - 2 * s, top + 3 * s, 4 * s, s, 'brothGold');
    c.set(cx - 1 * s, top + 1, 'catWhite');
  } else if (prop === 'snood') {
    c.rect(cx - 3 * s, crown, 6 * s, s, 'paperPink');
  }
}

function drawFace(c, prop, g) {
  const { cx, o } = g;
  if (prop === 'monocle' || prop === 'pounce') {
    // Gold monocle ring AROUND the right eye: the ring lives entirely outside
    // the eye block (1px clear) so the eye (painted later) stays whole and
    // the ring never touches the ear band.
    const ex = g.w === 24 ? cx + 2 : cx + 3; // right-eye left column (eyesAt rects)
    const ey = g.w === 24 ? o : o - 2; // right-eye top row
    const eyeW = g.w === 24 ? 2 : 5;
    const eyeH = g.w === 24 ? 2 : 7;
    const x0 = ex - 1;
    const x1 = ex + eyeW;
    const y0 = ey - 1;
    const y1 = ey + eyeH;
    for (let x = x0; x <= x1; x++) {
      c.set(x, y0, 'brothGold');
      c.set(x, y1, 'brothGold');
    }
    for (let y = y0; y <= y1; y++) {
      c.set(x0, y, 'brothGold');
      c.set(x1, y, 'brothGold');
    }
    c.set(x1, y1 + 1, 'brothGold');
    c.set(x1, y1 + 2, 'brothGold');
  } else if (prop === 'mask') {
    // Kitsune: white mask patches flanking the eyes, red whisker marks.
    // Kept to the outer cheeks (outside the eye block columns).
    if (g.w === 24) {
      c.rect(cx - 7, o, 2, 3, 'catWhite');
      c.rect(cx + 5, o, 2, 3, 'catWhite');
      c.set(cx - 7, o + 2, 'crimsonDeep');
      c.set(cx + 6, o + 2, 'crimsonDeep');
    } else {
      c.rect(cx - 14, o - 2, 4, 6, 'catWhite');
      c.rect(cx + 10, o - 2, 4, 6, 'catWhite');
      c.set(cx - 14, o + 3, 'crimsonDeep');
      c.set(cx + 13, o + 3, 'crimsonDeep');
    }
  } else if (prop === 'headphones') {
    // Lo-Fi Maine Coon: dark cups over the ears and a band arcing above them.
    // The band is 2px tall so the 1px ink outline leaves a slate fill row.
    const half = g.w === 24 ? 8 : 16;
    c.rect(cx - half, g.earTop, 2, 4, 'nightBlue');
    c.rect(cx + half - 1, g.earTop, 2, 4, 'nightBlue');
    const by = g.earTop - (g.w === 24 ? 1 : 2);
    c.rect(cx - half + 1, by, half * 2 - 2, 2, 'slate');
  } else if (prop === 'star' || prop === 'star_scarf') {
    // Idol pin: 3x3 gold star on the forehead, between the ear tips and the
    // eyes; gold reads against the pale forehead patch.
    const sy = g.w === 24 ? g.crown : g.crown + 1;
    c.bitmap(cx - 1, sy, ['.#.', '###', '.#.'], { '#': 'brothGold' });
    c.set(cx, sy + 1, 'glowPale');
  }
}

function drawBody(c, prop, g) {
  const { cx, neck, s } = g;
  const chin = neck; // first row below the muzzle
  if (prop === 'bowtie') {
    c.rect(cx - 2 * s, chin, 2 * s, 2 * s, 'crimsonDeep');
    c.rect(cx, chin, 2 * s, 2 * s, 'crimsonDeep');
    c.set(cx, chin + s, 'brothGold');
  } else if (prop === 'petal' || prop === 'sakura') {
    c.set(cx - 3 * s, g.earTop, 'sakura');
    c.set(cx + 3 * s, g.earTop + 1, 'blossomPale');
    c.set(cx + 2 * s, g.crown - 1, 'sakura');
  } else if (prop === 'coin') {
    c.ellipse(cx, chin + s, 2 * s, 2 * s, 'brothGold');
    c.set(cx, chin + s, 'woodDark');
    c.set(cx - s, chin, 'glowPale');
  } else if (prop === 'pounce') {
    // Sir Pounce-a-Lot: Ragdoll seal points, gold monocle (see drawFace), and
    // an indigo notebook held at the bib, below the muzzle.
    const bw = g.w === 24 ? 5 : 9;
    const bh = g.w === 24 ? 4 : 7;
    const bx = cx - 1;
    const by = chin + s;
    c.rect(bx, by, bw, bh, 'norenIndigo');
    c.rect(bx + 1, by + 1, bw - 2, 1, 'parchment');
    c.rect(bx + 1, by + 3, bw - 2, 1, 'parchment');
    c.rect(bx, by, 1, bh, 'nightBlue');
  } else if (prop === 'star_scarf') {
    // Idol Kitty Mikan: crimson scarf wrapped at the neck, tucked under chin.
    c.rect(cx - 3 * s, chin, 6 * s, s, 'crimsonDeep');
    c.rect(cx - 2 * s, chin + s, 4 * s, s, 'rosewood');
    c.rect(cx + s, chin + s, s, 2 * s, 'crimsonDeep');
  }
}

// 48x48 sticker bust: framed album card with a large head and a shoulder
// bib; the same markings/props are painted at 2x relative to the bubble.
function bust(id) {
  const [, fur, shade, accent, eyes, pattern, ears, prop] = S[id];
  const g = GEO.bust;
  const c = new CanvasV2(g.w, g.h);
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
  c.rect(21, 29, 6, 4, 'catWhite');
  propBack(c, prop, g);
  // Eyes are painted LAST so no face accessory can ever erase an eye pixel.
  eyesAt(c, g, eyes);
  c.set(24, 29, 'sakura');
  c.set(16, 34, 'blossomPale');
  c.set(32, 34, 'blossomPale');
  propFront(c, prop, g);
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
