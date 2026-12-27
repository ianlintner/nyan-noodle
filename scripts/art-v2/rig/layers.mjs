// Shared cat-rig layers. Every coat uses the same drawing code with a token map,
// so the original tabby frames stay byte-identical after the refactor.
// Back-to-front order: tail, body, pattern, head, ears; ink outline is applied last.

/** Token map: every value is a PALETTE_V2 token name. */
export const PALETTE_MAP = {
  tabby: {
    primary: 'tabbyOrange',
    secondary: 'misoOrange',
    accent: 'woodMid',
    belly: 'parchment',
    earInner: 'paperPink',
    eye: 'ink',
    nose: 'sakura',
    gold: 'brothGold',
    blush: 'crimsonDeep',
    highlight: 'cream',
    dark: 'charcoalFur',
    collar: 'crimsonDeep',
    muzzle: 'parchment',
  },
  grey: {
    primary: 'catGrey',
    secondary: 'slate',
    accent: 'stone',
    belly: 'pebbleLight',
    earInner: 'paperPink',
    eye: 'ink',
    nose: 'sakura',
    gold: 'brothGold',
    blush: 'crimsonDeep',
    highlight: 'steamWhite',
    dark: 'charcoalFur',
    collar: 'norenIndigo',
    muzzle: 'warmIvory',
  },
  black: {
    primary: 'charcoalFur',
    secondary: 'catBlack',
    accent: 'shadowSlate',
    belly: 'charcoalFur',
    earInner: 'charcoalFur',
    eye: 'brothGold',
    nose: 'plumRose',
    gold: 'lanternYellow',
    innerWedge: 'lanternYellow',
    blush: 'plumRose',
    highlight: 'brothGold',
    dark: 'catBlack',
    collar: 'crimsonDeep',
    muzzle: 'charcoalFur',
  },
  white: {
    primary: 'catWhite',
    secondary: 'warmIvory',
    accent: 'pebbleLight',
    belly: 'cream',
    earInner: 'paperPink',
    eye: 'ink',
    nose: 'sakura',
    gold: 'brothGold',
    blush: 'rosewood',
    highlight: 'steamWhite',
    dark: 'stone',
    collar: 'chiliRed',
    muzzle: 'cream',
  },
};

const bobOf = (anim, frame) =>
  anim === 'idle' ? [0, 1, 0, 1][frame] : anim === 'walk' ? [0, 1, 0, 1, 0, 1][frame] : 0;
const swayOf = (anim, frame) =>
  anim === 'walk' ? [0, 1, 2, 1, 0, -1][frame] : [0, 1, 0, -1][frame];
export const headX = (anim, frame) => (anim === 'walk' ? 14 + [0, 1, 2, 1, 0, -1][frame] : 16);
export const headY = (anim, frame) =>
  anim === 'slurp' ? 16 + (frame % 2) : anim === 'walk' ? 15 : 14;

/** 5 tail silhouettes: 0 upright NN-A0, 1 curled, 2 low flick, 3 bobtail, 4 plume. */
export function drawTail(c, anim, frame, P, shape = 0) {
  const sway = swayOf(anim, frame);
  if (shape === 1) {
    // Curled tail, tucked beside a sitting cat.
    c.rect(22, 32 + (frame % 2), 3, 6, P.primary);
    c.bitmap(20, 29 + (frame % 2), ['..pp', '.pPp', 'pPp.', '.pp.'], {
      p: P.primary,
      P: P.secondary,
    });
    c.set(24, 38 + (frame % 2), P.secondary);
    return;
  }
  if (shape === 2) {
    // Low flick for sleepy poses: never reaches x=31 so trim stays inset.
    c.rect(22, 36, 3, 6, P.primary);
    c.rect(21, 34, 3, 2, P.secondary);
    c.set(25, 41, P.secondary);
    return;
  }
  if (shape === 3) {
    // NN-A2.3 bobtail: short, round stump. Inset so the outline never clips.
    c.ellipse(23, 38, 3, 3, P.primary);
    c.rect(22, 35, 2, 3, P.secondary);
    c.set(24, 36, P.highlight ?? P.accent);
    return;
  }
  if (shape === 4) {
    // NN-A2.3 plume: tall fluffy tail with a bright tip; x <= 26 keeps trim inset.
    c.rect(22 + sway, 27, 4, 12, P.primary);
    c.bitmap(21 + sway, 23, ['.pp.', 'pPPp', 'pPPp', '.pp.'], {
      p: P.secondary,
      P: P.highlight ?? P.accent,
    });
    c.rect(23 + sway, 38, 2, 2, P.secondary);
    return;
  }
  if (anim === 'slurp') {
    c.bitmap(23, 27, ['.pp.', 'pssP', '.pp.'], { p: P.secondary, s: P.primary, P: P.accent });
    return;
  }
  c.rect(22 + sway, 29, 3, 10, P.primary);
  c.rect(21 + sway, 26, 2, 4, P.primary);
  c.rect(22 + sway, 25, 2, 2, P.accent);
  c.rect(24 + sway, 37, 1, 2, P.secondary);
}

/** Torso and legs. Seated poses keep the outline inset from x=0 and x=31. */
export function drawBody(c, anim, frame, P) {
  const bob = bobOf(anim, frame);
  if (anim === 'slurp') {
    c.ellipse(16, 36, 9, 7, P.primary);
    c.rect(11, 39, 10, 3, P.secondary);
    c.rect(12, 40, 3, 2, P.belly);
    c.rect(18, 40, 3, 2, P.belly);
    return;
  }
  const top = 20 + bob;
  const lift = anim === 'walk' ? [0, 1, 2, 1, 0, 1][frame] : 0;
  c.rect(9, top + 13, 4, 12 - lift, P.primary);
  c.rect(18, top + 13 - lift, 4, 12 + lift, P.secondary);
  c.rect(9, 43 - lift, 4, 2, P.gold);
  c.rect(18, 43, 4, 2, P.gold);
  c.ellipse(16, top + 9, 8, 10, P.primary);
  c.rect(22, top + 4, 2, 12, P.secondary);
  c.rect(8, top + 16, 16, 2, P.secondary);
}

/** Stripes and belly patch. New poses get a softer, shorter marking set. */
export function drawPattern(c, anim, frame, P) {
  if (anim === 'slurp') {
    c.bitmap(11, 32, ['p..p', '.pp.', 'p..p'], { p: P.accent });
    c.rect(14, 36, 4, 3, P.belly);
    return;
  }
  const dy = bobOf(anim, frame);
  c.bitmap(13, 24 + dy, ['p...p', '.p.p.', '..p..', '.p.p.'], { p: P.accent });
  c.rect(14, 32 + dy, 4, 3, P.belly);
  c.set(16, 22 + dy, P.gold);
}

/**
 * Rounded head, brow and muzzle. `withMuzzle: false` leaves the muzzle/nose
 * to the caller's expression layer (used by the A2 rig to avoid drawing two
 * noses). Default stays byte-identical for the frozen A1 frames.
 */
export function drawHead(c, anim, frame, P, withMuzzle = true) {
  const hx = headX(anim, frame);
  const hy = headY(anim, frame);
  c.ellipse(hx + 1, hy + 1, 10, 8, P.primary);
  c.rect(hx - 7, hy + 7, 15, 5, P.primary);
  c.rect(hx - 7, hy + 11, 15, 2, P.secondary);
  c.rect(hx + 8, hy + 2, 2, 8, P.secondary);
  c.rect(hx - 6, hy, 12, 2, P.gold);
  c.bitmap(hx - 2, hy + 2, ['p.p', '.p.', 'p.p'], { p: P.accent });
  if (!withMuzzle) return;
  if (anim === 'walk') {
    c.rect(hx - 10, hy + 8, 4, 3, P.muzzle);
    c.set(hx - 10, hy + 8, P.nose);
  } else {
    c.rect(hx - 3, hy + 10, 8, 3, P.muzzle);
    c.set(hx, hy + 10, P.nose);
  }
}

/** 3 ear silhouettes: 0 wide NN-A0 ears, 1 tall pointy ears, 2 folded. */
export function drawEars(c, anim, frame, P, shape = 0) {
  const y = anim === 'slurp' ? 8 + (frame % 2) : anim === 'walk' ? 9 : 6;
  const x = anim === 'walk' ? 14 : 16;
  if (shape === 2) {
    // NN-A2.3 folded ears: rounded flaps lying flat against the head.
    c.ellipse(x - 6, y + 2, 3, 2, P.primary);
    c.ellipse(x + 6, y + 2, 3, 2, P.primary);
    c.rect(x - 7, y + 3, 4, 1, P.earInner);
    c.rect(x + 4, y + 3, 4, 1, P.earInner);
    c.rect(x - 6, y + 4, 12, 1, P.accent);
    return;
  }
  if (shape === 1) {
    c.bitmap(x - 7, y - 1, ['o.....o', 'oo...oo', 'oep.peo', '.pp.pp.'], {
      o: P.primary,
      e: P.earInner,
      p: P.accent,
    });
    c.rect(x - 5, y + 3, 10, 1, P.accent);
    if (P.innerWedge) {
      // Stamp the contrast wedge on the drawn ear pixels, never at a fixed
      // head coordinate: both ears move with walk bobs and slurp head bob.
      c.set(x - 6, y + 1, P.innerWedge);
      c.set(x - 2, y + 1, P.innerWedge);
    }
    return;
  }
  c.bitmap(x - 8, y, ['oo.....oo', 'oep...peo', '.pp...pp.'], {
    o: P.primary,
    e: P.earInner,
    p: P.accent,
  });
  c.rect(x - 7, y + 3, 14, 1, P.accent);
  if (P.innerWedge) {
    c.set(x - 7, y + 1, P.innerWedge);
    c.set(x - 1, y + 1, P.innerWedge);
  }
}

/** 1px ink perimeter around every opaque pixel of the canvas. */
export function applyOutline(c) {
  const add = [];
  for (let y = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++) {
      if (c.at(x, y)[3] !== 0) continue;
      if (c.at(x - 1, y)[3] || c.at(x + 1, y)[3] || c.at(x, y - 1)[3] || c.at(x, y + 1)[3])
        add.push([x, y]);
    }
  for (const [x, y] of add) c.set(x, y, 'ink');
  return c;
}
