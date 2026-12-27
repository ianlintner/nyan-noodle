// NN-A2.3 coat token maps for the eight post-NN-A1 breeds. PALETTE_MAP in
// layers.mjs stays strictly 4 coats so the A1 silhouette/hash tests keep
// passing; all new tokens live here. Every value is a PALETTE_V2 token name.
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
    earShape: 0,
    tailShape: 3,
  },
};

export const COAT_IDS_A2 = Object.keys(COATS_A2);

/**
 * Signature markings drawn after the head/ears. These are what make each
 * breed read instantly on the contact sheet. Every value must be a v2 token.
 */
export function coatSignature(c, coat, frame, P, hy = 14, hx = 16, withFace = true) {
  const t = frame % 2;
  switch (coat) {
    case 'sakura':
      // Pink ear/tail tips come from the token map; the petal dot and blush
      // are stamped relative to the head so they always land on fur.
      c.set(16, hy + 1, P.accent);
      c.set(hx - 6, hy + 10, P.blush);
      c.set(hx + 6, hy + 10, P.blush);
      c.set(16, 36 + t, P.accent);
      break;
    case 'calico':
      // Asymmetric orange/black patches on head and back.
      c.rect(hx - 7, hy + 2, 4, 3, 'tabbyOrange');
      c.rect(hx + 5, hy + 3, 4, 3, 'catBlack');
      c.rect(12, 27 + t, 4, 4, 'tabbyOrange');
      c.rect(18, 29, 3, 3, 'catBlack');
      break;
    case 'siamese':
      // Seal mask, dark ears/paws/tail tip. Eyes are stamped only for the
      // legacy idle face: blink/happy/sleepy/slurp and all new poses own
      // their eye shapes and must not be repainted with open blue eyes.
      c.rect(hx - 5, hy + 5, 11, 3, 'siameseSeal');
      c.rect(hx - 4, hy + 8, 9, 2, 'siameseSeal');
      c.rect(10, 42, 4, 2, 'siameseSeal');
      c.rect(19, 42, 4, 2, 'siameseSeal');
      c.set(24, 38, 'siameseSeal');
      if (withFace) {
        c.rect(hx - 5, hy + 6, 2, 2, 'seafoamGlaze');
        c.rect(hx + 3, hy + 6, 2, 2, 'seafoamGlaze');
      }
      break;
    case 'tuxedo':
      // Crisp white bib, muzzle and four socks on an obsidian coat.
      c.bitmap(12, 26, ['.ww.', 'wwww', 'wwww', '.ww.'], { w: 'catWhite' });
      c.rect(9, 39, 4, 3, 'catWhite');
      c.rect(18, 39, 4, 3, 'catWhite');
      c.rect(13, 29, 7, 3, 'catWhite');
      break;
    case 'ragdoll':
      // Fluffy neck ruff and soft seal ear wash with blue eyes.
      c.bitmap(9, 24, ['w..w', 'wwww', '.ww.'], { w: 'catWhite' });
      c.rect(21, 25, 3, 3, 'catWhite');
      if (withFace) {
        c.rect(hx - 5, hy + 6, 2, 2, 'seafoamGlaze');
        c.rect(hx + 3, hy + 6, 2, 2, 'seafoamGlaze');
      }
      c.rect(10, 26, 4, 2, 'siameseSeal');
      break;
    case 'tortie':
      // Mottled orange/black marbling with a gold chin.
      c.bitmap(9, 26, ['o.o.', '.o.o', 'o.o.'], { o: 'tabbyOrange' });
      c.rect(18, 25 + t, 5, 3, 'caramelFur');
      c.rect(hx - 3, hy + 2, 4, 2, 'tabbyOrange');
      c.rect(14, 30, 5, 2, 'brothGold');
      break;
    case 'cream_bobtail':
      // Plush muzzle, warm golden ear/tail tips and compact silhouette.
      c.rect(12, 28, 9, 3, 'steamWhite');
      c.rect(hx - 6, hy, 3, 2, 'brothGold');
      c.rect(hx + 4, hy, 3, 2, 'brothGold');
      c.set(24, 35, 'brothGold');
      c.set(16, 30, 'sakura');
      break;
    case 'maneki_vip':
      // Gold/red festival patches, a gold collar and a raised lucky paw.
      c.rect(10, 27, 3, 3, 'chiliRed');
      c.rect(20, 27, 3, 3, 'brothGold');
      c.rect(11, 32, 11, 2, 'chiliRed');
      c.rect(15, 32, 3, 2, 'brothGold');
      c.rect(8, 30 - t, 3, 4, 'catWhite');
      c.set(9, 29 - t, 'brothGold');
      break;
  }
}
