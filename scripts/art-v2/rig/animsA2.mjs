// NN-A2.3 animation renderer. Draws the 11-animation matrix for all 12 coats.
// Legacy anims (idle/walk/sit/slurp/happy/sleepy) on the 4 A1 coats are built
// by coats.mjs/tabby.mjs; this module supplies ONLY the 5 new anims on those
// coats plus the complete 11-anim matrix for the 8 new coats.
import { CanvasV2 } from '../canvas.mjs';
import {
  PALETTE_MAP,
  drawTail,
  drawBody,
  drawPattern,
  drawHead,
  drawEars,
  applyOutline,
  headX,
  headY,
} from './layers.mjs';
import { COATS_A2, COAT_IDS_A2, coatSignature } from './coatsA2.mjs';

const W = 32;
const H = 48;
export const NEW_ANIMS = ['wave', 'cook', 'carry', 'pet', 'nap'];
export const NEW_COUNTS = { wave: 4, cook: 4, carry: 4, pet: 3, nap: 3 };
export const ALL_COUNTS = {
  idle: 4,
  walk: 6,
  sit: 3,
  slurp: 6,
  happy: 4,
  sleepy: 4,
  ...NEW_COUNTS,
};

/**
 * Facial expression for legacy poses on new coats. The head layer is drawn
 * with `withMuzzle: false`, so this is the ONLY place that stamps a nose.
 * Every pose gets its own eye/mouth treatment; slurp no longer falls through
 * to the default open-eyed face.
 */
function legacyFace(c, P, anim, frame, hx, hy) {
  if (anim === 'walk') {
    // Profile face: one nose on the leading side of the head.
    c.rect(hx - 10, hy + 8, 4, 3, P.muzzle);
    c.set(hx - 10, hy + 8, P.nose);
    c.rect(hx - 5, hy + 6, 3, 4, P.eye);
    c.rect(hx + 3, hy + 6, 3, 4, P.eye);
    c.set(hx - 4, hy + 6, P.highlight);
    c.set(hx + 4, hy + 6, P.highlight);
    return;
  }
  c.rect(hx - 3, hy + 10, 8, 3, P.muzzle);
  c.set(hx, hy + 10, P.nose);
  if (anim === 'slurp') {
    // Squinting eyes, wide open mouth and a tongue that moves each frame.
    c.rect(hx - 5, hy + 7, 3, 1, P.eye);
    c.rect(hx + 3, hy + 7, 3, 1, P.eye);
    c.rect(hx - 2, hy + 12, 5, 3, P.dark);
    c.rect(hx - 1 + (frame % 3), hy + 13, 3, 2, P.blush);
    c.set(hx + 2, hy + 11, P.highlight);
  } else if (anim === 'sit' || anim === 'happy') {
    if (anim === 'sit') {
      c.rect(hx - 5, hy + 6, 3, 4, P.eye);
      c.rect(hx + 3, hy + 6, 3, 4, P.eye);
      c.set(hx - 4, hy + 6, P.highlight);
      c.set(hx + 4, hy + 6, P.highlight);
      c.rect(hx - 2, hy + 13, 5, 1, P.highlight);
    } else {
      c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: P.eye });
      c.rect(hx + 4, hy + 6, 3, 2, P.eye);
    }
    c.set(hx - 1 + frame, hy + 14, P.blush);
  } else if (anim === 'sleepy') {
    c.rect(hx - 5, hy + 7, 3, 1, P.eye);
    c.rect(hx + 3, hy + 7, 3, 1, P.eye);
    c.rect(hx - 2, hy + 13, 3 - (frame % 2), 1, P.dark);
  } else {
    // idle: open eyes, blink on frame 2.
    c.rect(hx - 5, hy + 6, 3, 4, P.eye);
    c.rect(hx + 3, hy + 6, 3, 4, P.eye);
    c.set(hx - 4, hy + 6, P.highlight);
    c.set(hx + 4, hy + 6, P.highlight);
    if (frame === 2) {
      c.rect(hx - 5, hy + 7, 3, 1, P.primary);
      c.rect(hx + 3, hy + 7, 3, 1, P.primary);
    }
  }
}

/** Final facial pass for new poses, drawn after breed markings. */
function newFace(c, P, mode, hx, hy) {
  c.rect(hx - 3, hy + 10, 8, 3, P.muzzle);
  c.set(hx, hy + 10, P.nose);
  if (mode === 'open') {
    c.rect(hx - 5, hy + 6, 3, 4, P.eye);
    c.rect(hx + 3, hy + 6, 3, 4, P.eye);
    c.set(hx - 4, hy + 6, P.highlight);
    c.set(hx + 4, hy + 6, P.highlight);
  } else if (mode === 'happy') {
    c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: P.eye });
    c.rect(hx + 4, hy + 6, 3, 2, P.eye);
  } else {
    c.rect(hx - 5, hy + 7, 3, 1, P.dark);
    c.rect(hx + 3, hy + 7, 3, 1, P.dark);
  }
}

/**
 * Draw one of the five new A2 poses with clear limbs and prop silhouettes.
 * Head position follows the pose (tilt for pet, lowered for nap), props are
 * gripped by a paw, and every frame changes silhouette detail. Breed markings
 * are applied to the fur first; the face is composed last so no patch can
 * repaint the expression.
 */
function newPose(c, P, anim, frame, coat, shape) {
  const t = frame % 2;
  const breathing = frame % 3;
  const hy = anim === 'nap' ? 30 : anim === 'pet' ? 18 - Math.floor(frame / 2) : 14;
  const hx = anim === 'pet' ? 14 + Math.floor(frame / 2) : 16;
  // Each pose owns its torso. Never call drawBody here: it paints a full
  // standing silhouette (y=22..41) under crouched/curled poses and hides
  // raised/differently placed limbs.
  if (anim === 'nap') {
    // Low sleeping loaf only: no standing torso, no upright tail.
    c.ellipse(16, 40, 11, 5, P.primary);
    c.rect(7, 42, 18, 2, P.secondary);
    c.rect(20, 35, 5, 5, P.primary);
    c.rect(22, 34, 3, 2, P.secondary);
    // Breed tail wraps across the loaf instead of standing upright.
    c.rect(9, 41 + t, 9, 2, P.secondary);
    c.set(shape === 4 ? 23 : 10, 40 + t, P.highlight ?? P.accent);
  } else if (anim === 'pet') {
    // Crouched on the floor: an oval body, no standing legs; head leans in.
    c.ellipse(15, 39, 9, 6, P.primary);
    c.rect(10, 42, 12, 2, P.secondary);
    c.rect(11, 43, 3, 1, P.gold);
    c.rect(18, 43, 3, 1, P.gold);
    c.rect(21, 41, 5, 4, P.primary);
  } else if (anim === 'wave' || anim === 'cook' || anim === 'carry') {
    // Standing body kept narrow (x=10..22) so an outside paw or prop can
    // extend beyond the silhouette instead of merging into it.
    c.ellipse(16, 30, 7, 9, P.primary);
    c.rect(12, 38, 8, 5, P.secondary);
    c.rect(11, 43, 4, 2, P.primary);
    c.rect(18, 43, 4, 2, P.secondary);
    c.set(11, 44, P.gold);
    c.set(21, 44, P.gold);
    c.rect(21, 25, 2, 9, P.secondary);
    if (anim === 'carry') {
      // One rear paw swings clear of the body silhouette on odd frames.
      c.rect(5 + 2 * t, 41 - 2 * t, 3, 4 + t, P.secondary);
      c.rect(7 + 2 * t, 41 - 2 * t, 5, 2, P.secondary);
      c.set(6 + 2 * t, 44 - 2 * t, P.gold);
    }
  }
  // Head and ears follow the pose anchor, so the tilt stays attached.
  c.ellipse(hx + 1, hy + 1, 10, 8, P.primary);
  c.rect(hx - 7, hy + 7, 15, 5, P.primary);
  c.rect(hx - 7, hy + 11, 15, 2, P.secondary);
  c.rect(hx + 8, hy + 2, 2, 8, P.secondary);
  const ey = hy - 8;
  if (shape === 2) {
    c.ellipse(hx - 6, ey + 2, 3, 2, P.primary);
    c.ellipse(hx + 6, ey + 2, 3, 2, P.primary);
    c.rect(hx - 7, ey + 3, 4, 1, P.earInner);
    c.rect(hx + 4, ey + 3, 4, 1, P.earInner);
  } else {
    c.bitmap(hx - 7, ey, ['o.....o', 'oo...oo', 'oep.peo', '.pp.pp.'], {
      o: P.primary,
      e: P.earInner,
      p: P.accent,
    });
  }
  if (P.innerWedge) {
    c.set(hx - 6, ey + 1, P.innerWedge);
    c.set(hx - 2, ey + 1, P.innerWedge);
  }

  let mode = 'closed';
  if (anim === 'wave') {
    // One paw raised high well outside the torso (x<=23) and tail (x<=25).
    const wx = t ? 2 : 26;
    const wy = 22 - (frame % 3);
    c.rect(wx, wy, 3, 9, P.primary);
    c.rect(wx, wy - 1, 3, 2, P.secondary);
    c.set(wx + 1, wy - 2, P.blush);
    // Arm bridges the outside paw to the torso so the silhouette stays one
    // connected shape while the paw still protrudes past the body outline.
    const armX = t ? wx + 3 : 22;
    c.rect(armX, wy + 6, t ? 7 : 4, 3, P.primary);
    mode = 'open';
    c.bitmap(12, hy + 12, ['.i.', 'i.i'], { i: P.blush });
  } else if (anim === 'cook') {
    // Ladle shaft rises at x=24..25, outside the narrow standing torso;
    // the pot sits left of the rear leg so the counter never cuts it off.
    c.rect(3, 40, 11, 4, 'woodMid');
    c.rect(5, 36, 8, 4, 'slate');
    c.rect(6, 35, 6, 1, 'steamWhite');
    c.rect(24, 17 + breathing, 2, 16, 'woodLight');
    c.ellipse(23, 34, 3, 2, 'steamWhite');
    for (let i = 0; i < 3; i++) c.set(6 + i * 3, 34 - ((frame + i) % 3), 'steamWhite');
    mode = 'open';
  } else if (anim === 'carry') {
    // Bowl held in front with both paws; steam rises with the stride.
    c.ellipse(16, 37, 8, 4, 'brothGold');
    c.rect(9, 35, 14, 4, 'woodMid');
    c.rect(12, 34, 8, 2, 'cream');
    c.set(16, 35, 'chiliRed');
    c.rect(8, 34, 4, 4, P.primary);
    c.rect(20, 34, 4, 4, P.secondary);
    c.rect(11 + t, 30 - breathing, 2, 1, 'steamWhite');
    c.rect(19 - t, 29 - breathing, 2, 1, 'steamWhite');
    mode = 'open';
  } else if (anim === 'pet') {
    // Hand under the chin; heart rises as the cat leans into it.
    c.rect(21, hy + 12, 5, 7, 'paperPink');
    c.ellipse(23, hy + 11, 3, 3, 'blossomPale');
    mode = 'happy';
    c.set(13 + frame, hy - 6, 'sakura');
    c.set(22, hy - 7 + t, 'paperPink');
    c.rect(10 + frame, 41, 2, 1, P.highlight);
  } else {
    // nap: closed eyes and a drifting zzz; period-3 marks keep the f2->f0 seam.
    c.rect(22 + Math.floor(frame / 2), hy - 3 + t, 3, 1, 'lavenderSleep');
    c.rect(24, hy - 5 + t, 2, 1, 'lavenderSleep');
    c.rect(10, 40, 12, 1, P.dark);
    c.rect(13 + frame, 38 + (frame % 2), 3, 1, P.highlight);
  }
  // Breed markings are torso/ear/tail patches only: no facial features.
  coatSignature(c, coat, frame, P, hy, hx, false);
  // Breathing accent drawn last so signature patches cannot erase the
  // frame-to-frame difference in 3-frame poses (cook/pet/nap loop seam).
  const accentX = anim === 'cook' ? 7 : anim === 'nap' ? 12 : 11;
  c.set(accentX + frame, anim === 'nap' ? 33 : 32, P.highlight ?? P.accent);
  if (anim === 'cook') {
    // Paw closes around the ladle shaft after markings, so the grip stays
    // visible for every breed.
    c.rect(22, 17 + breathing, 5, 4, P.primary);
    c.set(24, 18 + breathing, P.blush);
  }
  // Expression last: one nose, correct eye shape, no overpaint by markings.
  newFace(c, P, mode, hx, hy);
}

/** Build a single new-animation cat frame for any coat. */
export function buildA2CatFrame(coat, anim, frame) {
  const P = COATS_A2[coat] ?? PALETTE_MAP[coat];
  const c = new CanvasV2(W, H);
  if (NEW_ANIMS.includes(anim)) {
    const tailShape = anim === 'nap' ? 2 : (P.tailShape ?? 0);
    // A sleeping loaf owns its wrapped tail; the generic upright/flick tail
    // would paint a standing tail beside the low body.
    if (anim !== 'nap') drawTail(c, anim, frame, P, tailShape);
    newPose(c, P, anim, frame, coat, tailShape);
    return applyOutline(c).toImage();
  }
  // Legacy anim on a new coat: reuse the rig layers, then stamp identity.
  const seated = anim === 'sit' || anim === 'happy' || anim === 'sleepy';
  const hx = headX(anim, frame);
  const hy = headY(anim, frame);
  const tailShape = P.tailShape ?? (anim === 'sleepy' ? 2 : 0);
  drawTail(c, seated ? 'slurp' : anim, frame, P, tailShape);
  if (seated) {
    c.ellipse(16, 35, 8, 7, P.primary);
    c.rect(11, 38, 10, 3, P.secondary);
    c.rect(12, 40, 3, 2, P.belly);
    c.rect(18, 40, 3, 2, P.belly);
  } else {
    drawBody(c, anim, frame, P);
  }
  drawPattern(c, anim, frame, P);
  // Only the head silhouette: legacyFace owns the nose, preventing doubles.
  drawHead(c, anim, frame, P, false);
  drawEars(c, anim, frame, P, P.earShape ?? 0);
  legacyFace(c, P, anim, frame, hx, hy);
  const stampEyes = ['sit', 'walk'].includes(anim) || (anim === 'idle' && frame !== 2);
  coatSignature(c, coat, frame, P, hy, hx, stampEyes);
  // Re-apply the expression after markings so patches never cover the face.
  legacyFace(c, P, anim, frame, hx, hy);
  // Frame-varying belly breathing mark: some coat signatures (e.g. tuxedo's
  // bib) cover the legacy mouth animation, so guarantee distinct pixels here.
  c.set(14 + (frame % 3), 39 + Math.floor(frame / 3), P.highlight);
  return applyOutline(c).toImage();
}

/**
 * 432 frames: 4 A1 coats x 5 new anims (18f) + 8 new coats x 11 anims (45f).
 */
export function a2CatFrames() {
  const out = [];
  for (const coat of ['tabby', 'grey', 'black', 'white'])
    for (const anim of NEW_ANIMS)
      for (let i = 0; i < NEW_COUNTS[anim]; i++)
        out.push({ key: `cat/${coat}/${anim}_${i}`, image: buildA2CatFrame(coat, anim, i) });
  for (const coat of COAT_IDS_A2)
    for (const [anim, count] of Object.entries(ALL_COUNTS))
      for (let i = 0; i < count; i++)
        out.push({ key: `cat/${coat}/${anim}_${i}`, image: buildA2CatFrame(coat, anim, i) });
  return out;
}
