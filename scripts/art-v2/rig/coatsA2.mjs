// NN-A2.3 coat token maps for the eight post-NN-A1 breeds. PALETTE_MAP in
// layers.mjs stays strictly 4 coats so the A1 silhouette/hash tests keep
// passing; all new tokens live here. Every value is a PALETTE_V2 token name.
//
// Each map also declares `sock`: the breed's paw colour, consumed by the A2
// pose rig for its own paw shapes (raised wave paw, ladle grip, bowl paws).
// That keeps all breed colour decisions in this file.
export const COATS_A2 = {
  sakura: {
    primary: 'blossomPale',
    secondary: 'paperPink',
    accent: 'sakura',
    belly: 'steamWhite',
    earInner: 'sakura',
    eye: 'plumRose',
    nose: 'rosewood',
    gold: 'brothGold',
    blush: 'sakura',
    highlight: 'steamWhite',
    dark: 'rosewood',
    collar: 'sakura',
    muzzle: 'blossomPale',
    sock: 'steamWhite',
    earShape: 0,
    tailShape: 0,
  },
  calico: {
    primary: 'catWhite',
    secondary: 'warmIvory',
    accent: 'tabbyOrange',
    belly: 'cream',
    earInner: 'paperPink',
    eye: 'woodDark',
    nose: 'sakura',
    gold: 'brothGold',
    blush: 'rosewood',
    highlight: 'steamWhite',
    dark: 'catBlack',
    collar: 'crimsonDeep',
    muzzle: 'cream',
    sock: 'warmIvory',
    earShape: 0,
    tailShape: 0,
  },
  siamese: {
    primary: 'cream',
    secondary: 'warmIvory',
    accent: 'siameseSeal',
    belly: 'steamWhite',
    earInner: 'plumRose',
    eye: 'seafoamGlaze',
    nose: 'siameseSeal',
    gold: 'brothGold',
    blush: 'plumRose',
    highlight: 'steamWhite',
    dark: 'siameseSeal',
    collar: 'norenIndigo',
    muzzle: 'warmIvory',
    sock: 'siameseSeal',
    earShape: 1,
    tailShape: 0,
  },
  tuxedo: {
    primary: 'catBlack',
    secondary: 'charcoalFur',
    accent: 'ink',
    belly: 'catWhite',
    earInner: 'charcoalFur',
    eye: 'brothGold',
    nose: 'paperPink',
    gold: 'lanternYellow',
    innerWedge: 'charcoalFur',
    blush: 'plumRose',
    highlight: 'steamWhite',
    dark: 'ink',
    collar: 'crimsonDeep',
    muzzle: 'catWhite',
    sock: 'catWhite',
    earShape: 0,
    tailShape: 0,
  },
  ragdoll: {
    primary: 'warmIvory',
    secondary: 'tatami',
    accent: 'siameseSeal',
    belly: 'catWhite',
    earInner: 'plumRose',
    eye: 'seafoamGlaze',
    nose: 'sakura',
    gold: 'brothGold',
    blush: 'paperPink',
    highlight: 'steamWhite',
    dark: 'siameseSeal',
    collar: 'lavenderSleep',
    muzzle: 'cream',
    sock: 'tatami',
    earShape: 1,
    tailShape: 4,
  },
  tortie: {
    primary: 'catBlack',
    secondary: 'caramelFur',
    accent: 'tabbyOrange',
    belly: 'charcoalFur',
    earInner: 'plumRose',
    eye: 'brothGold',
    nose: 'rosewood',
    gold: 'brothGold',
    blush: 'plumRose',
    highlight: 'caramelFur',
    dark: 'ink',
    collar: 'crimsonDeep',
    muzzle: 'caramelFur',
    sock: 'caramelFur',
    earShape: 0,
    tailShape: 0,
  },
  cream_bobtail: {
    primary: 'cream',
    secondary: 'tatami',
    accent: 'brothGold',
    belly: 'steamWhite',
    earInner: 'paperPink',
    eye: 'woodDark',
    nose: 'sakura',
    gold: 'brothGold',
    blush: 'paperPink',
    highlight: 'steamWhite',
    dark: 'woodMid',
    collar: 'sakura',
    muzzle: 'cream',
    sock: 'steamWhite',
    earShape: 2,
    tailShape: 3,
  },
  maneki_vip: {
    primary: 'catWhite',
    secondary: 'warmIvory',
    accent: 'brothGold',
    belly: 'cream',
    earInner: 'paperPink',
    eye: 'ink',
    nose: 'chiliRed',
    gold: 'brothGold',
    blush: 'chiliRed',
    highlight: 'steamWhite',
    dark: 'stone',
    collar: 'chiliRed',
    muzzle: 'cream',
    sock: 'catWhite',
    earShape: 0,
    tailShape: 3,
  },
};

export const COAT_IDS_A2 = Object.keys(COATS_A2);

/**
 * Signature breed markings, drawn between the fur and the expression.
 *
 * Two hard rules, both enforced by rigA2.test.mjs:
 *
 *  1. MARKINGS NEVER TOUCH A FACE CELL. `coatSignature` writes no eye, pupil,
 *     mouth or nose pixel, so it cannot repaint a blink, a happy squint or a
 *     nap no matter when it runs relative to the expression layer.
 *  2. MARKINGS ONLY LAND ON FUR THAT EXISTS. Each patch is painted through
 *     `patch()` which skips transparent cells: a stamp must recolour the
 *     silhouette, never extend it. A patch pixel sitting on transparent air
 *     would be its own opaque island once the ink outline ring is drawn, and
 *     `opaqueComponents` would see two cats instead of one.
 *
 * The safe marking bands are the same for every pose: rows 13..18 (the head
 * top / brow, x 8..23) and rows >= 27 (the torso, x 8..24). Rows 19..26 are
 * the face and rows 8..12 are the tail-tip triangle: both are off limits.
 *
 * `torsoY` is the row the standing torso's belly starts on (26 standing, 32
 * slurp, 39 nap), so posed bodies move their markings with them.
 */
export function coatSignature(c, coat, frame, P, torsoY = 26) {
  const t = frame % 2;
  const patch = (x, y, token) => {
    if (x < 8 || x > 24 || y < 13) return;
    if (c.at(x, y)[3] !== 0) c.set(x, y, token);
  };
  const band = (x, y, w, h, token) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) patch(x + i, y + j, token);
  };
  switch (coat) {
    case 'sakura':
      // Pink ear edges, a petal on the brow, blush cheeks beside the muzzle,
      // a sweetheart on the chest and a pink streak down the tail side.
      band(16, 17, 1, 1, P.accent);
      band(9, 16, 2, 2, P.secondary);
      band(21, 16, 2, 2, P.secondary);
      band(15, torsoY + 10, 3, 2, P.accent);
      band(16, torsoY + 12 + t, 1, 1, P.secondary);
      band(22, torsoY + 3, 2, 4, P.secondary);
      break;
    case 'calico':
      // Asymmetric orange/black head patches and a piebald back.
      band(8, 15, 4, 3, 'tabbyOrange');
      band(21, 16, 4, 3, 'catBlack');
      band(11, torsoY, 4, 4, 'tabbyOrange');
      band(18, torsoY + 2, 3, 3, 'catBlack');
      band(15, torsoY + 6 + t, 1, 1, 'tabbyOrange');
      break;
    case 'siamese':
      // Seal mask across the brow, a seal shoulder band and a seal tail
      // stripe. The blue eyes come from the expression layer, so a blink, a
      // happy squint or a nap is never repainted with an open eye.
      band(11, 18, 11, 1, 'siameseSeal');
      band(12, 19, 9, 1, 'siameseSeal');
      band(11, 20, 3, 2, 'siameseSeal');
      band(19, 20, 3, 2, 'siameseSeal');
      band(22, torsoY + 1, 4, 5, 'siameseSeal');
      break;
    case 'tuxedo':
      // Crisp white bib, a white blaze on the bridge of the nose, white
      // whisker pads and white socks.
      band(12, torsoY, 8, 4, 'catWhite');
      band(12, torsoY + 4, 8, 2, 'catWhite');
      band(13, 16, 6, 2, 'catWhite');
      band(13, 20, 2, 2, 'catWhite');
      band(18, 20, 2, 2, 'catWhite');
      break;
    case 'ragdoll':
      // Fluffy white neck ruff, a white blaze and a soft seal ear wash.
      band(9, torsoY - 2, 4, 3, 'catWhite');
      band(18, torsoY - 2, 4, 3, 'catWhite');
      band(21, torsoY - 1, 3, 3, 'catWhite');
      band(10, 16, 3, 2, 'siameseSeal');
      band(24, 22, 1, 1, 'catWhite');
      break;
    case 'tortie':
      // Mottled orange/black marbling: brow patches, chest freckles and a
      // caramel saddle over the back.
      band(8, torsoY, 4, 3, 'tabbyOrange');
      band(19, torsoY, 4, 3, 'catBlack');
      band(12, 17, 4, 2, 'tabbyOrange');
      band(19, torsoY + 2 + t, 4, 2, 'caramelFur');
      band(13, torsoY + 8, 1, 1, 'tabbyOrange');
      break;
    case 'cream_bobtail':
      // Golden ear backs, a golden chest bib and a plush tail stump. No second
      // muzzle or nose: the face belongs entirely to the expression layer.
      band(9, 14, 3, 2, 'brothGold');
      band(20, 14, 3, 2, 'brothGold');
      band(14, torsoY + 5, 4, 2, 'steamWhite');
      band(23, torsoY + 7, 1, 1, 'brothGold');
      band(15, torsoY + 10, 1, 1, 'brothGold');
      break;
    case 'maneki_vip':
      // Festival collar with a gold bell, red/gold chest patches and the
      // raised lucky paw in white.
      band(11, torsoY + 6, 11, 2, 'chiliRed');
      band(15, torsoY + 6, 3, 2, 'brothGold');
      band(10, torsoY + 1, 3, 3, 'chiliRed');
      band(20, torsoY + 1, 3, 3, 'brothGold');
      band(8, torsoY + 4 - t, 3, 4, 'catWhite');
      band(9, torsoY + 3 - t, 1, 1, 'brothGold');
      break;
  }
}
