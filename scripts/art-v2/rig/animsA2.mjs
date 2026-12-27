// NN-A2.3 animation renderer. Draws the 11-animation matrix for all 12 coats.
// Legacy anims (idle/walk/sit/slurp/happy/sleepy) on the 4 A1 coats are built
// by coats.mjs/tabby.mjs; this module supplies ONLY the 5 new anims on those
// coats plus the complete 11-anim matrix for the 8 new coats.
//
// Composition contract:
//   fur layer  -> breed markings (torso/ear/tail only, never a face cell)
//              -> props/limbs
//              -> FACE, owned by exactly one expression function per pose.
// `legacyFace` and `newFace` are the only writers of eyes/mouth/nose, and
// `coatSignature` carves the same expression box out of every marking, so a
// patch can never sit on an eye, muzzle or nose - not before the expression
// (which would mutate the eye block) and not after it (which would erase it).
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

/** Paw fill for a breed: the explicit `sock` token, else its belly colour. */
const sockOf = (P) => P.sock ?? P.belly;

/** Muzzle/nose for a front-facing head. The ONLY nose a front face gets. */
function muzzle(c, P, hx, hy) {
  c.rect(hx - 3, hy + 10, 8, 3, P.muzzle);
  c.set(hx, hy + 10, P.nose);
}

/** Open eyes: 3x4 filled blocks with a corner highlight (the A1 shape). */
function openEyes(c, P, hx, hy) {
  c.rect(hx - 5, hy + 6, 3, 4, P.eye);
  c.rect(hx + 3, hy + 6, 3, 4, P.eye);
  c.set(hx - 4, hy + 6, P.highlight);
  c.set(hx + 4, hy + 6, P.highlight);
}

/** Closed eyes: ONE flat 3x1 line per eye and nothing else on the block. */
function shutEyes(c, P, hx, hy, row = 7) {
  c.rect(hx - 5, hy + row, 3, 1, P.eye);
  c.rect(hx + 3, hy + row, 3, 1, P.eye);
}

/**
 * Facial expression for the legacy poses on new coats. The head layer is
 * drawn with `withMuzzle: false`, so this is the only place that stamps a
 * nose. Every pose owns its eye block: `idle_2` is a real blink (no 3x4 eye
 * block left behind, unlike the A1 frames the frozen hashes pin).
 */
function legacyFace(c, P, anim, frame, hx, hy) {
  if (anim === 'walk') {
    // Profile face: the head layer's own muzzle rule (leading-side muzzle,
    // nose on its top-left cell) plus two 3x4 eye blocks anchored to the
    // swaying head so the face never drifts off the ellipse.
    c.rect(hx - 10, hy + 8, 4, 3, P.muzzle);
    c.set(hx - 10, hy + 8, P.nose);
    c.rect(hx - 5, hy + 6, 3, 4, P.eye);
    c.rect(hx + 3, hy + 6, 3, 4, P.eye);
    c.set(hx - 4, hy + 6, P.highlight);
    c.set(hx + 4, hy + 6, P.highlight);
    return;
  }
  muzzle(c, P, hx, hy);
  if (anim === 'slurp') {
    // Squinting eyes, wide open mouth and a tongue that moves each frame.
    c.rect(hx - 5, hy + 7, 3, 1, P.eye);
    c.rect(hx + 3, hy + 7, 3, 1, P.eye);
    c.rect(hx - 2, hy + 12, 5, 3, P.dark);
    c.rect(hx - 1 + (frame % 3), hy + 13, 3, 2, P.blush);
    c.set(hx + 2, hy + 11, P.highlight);
  } else if (anim === 'sit') {
    openEyes(c, P, hx, hy);
    c.rect(hx - 2, hy + 13, 5, 1, P.highlight);
    c.set(hx - 1 + frame, hy + 14, P.blush);
  } else if (anim === 'happy') {
    c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: P.eye });
    c.rect(hx + 4, hy + 6, 3, 2, P.eye);
    c.set(hx - 1 + frame, hy + 14, P.blush);
  } else if (anim === 'sleepy') {
    shutEyes(c, P, hx, hy);
    c.rect(hx - 2, hy + 13, 3 - (frame % 2), 1, P.dark);
  } else if (anim === 'idle' && frame === 2) {
    shutEyes(c, P, hx, hy);
  } else {
    openEyes(c, P, hx, hy);
  }
}

/** Final facial pass for the 5 new poses, drawn after the markings. */
function newFace(c, P, mode, hx, hy) {
  muzzle(c, P, hx, hy);
  if (mode === 'open') openEyes(c, P, hx, hy);
  else if (mode === 'happy') {
    c.bitmap(hx - 6, hy + 6, ['i.i', '.i.'], { i: P.eye });
    c.rect(hx + 4, hy + 6, 3, 2, P.eye);
  } else {
    // 'closed' (nap) and 'shut': one flat 3x1 lid per eye, nothing else.
    shutEyes(c, P, hx, hy, 7);
  }
}

/** Shared head+ears block for the 5 new poses. */
function newHead(c, P, shape, hx, hy) {
  c.ellipse(hx + 1, hy + 1, 10, 8, P.primary);
  c.rect(hx - 7, hy + 7, 15, 5, P.primary);
  c.rect(hx - 7, hy + 11, 15, 2, P.secondary);
  c.rect(hx + 8, hy + 2, 2, 8, P.secondary);
  const ey = hy - 8;
  if (shape === 2) {
    // Folded ears (bobtail): round flaps flat against the skull.
    c.ellipse(hx - 6, ey + 2, 3, 2, P.primary);
    c.ellipse(hx + 6, ey + 2, 3, 2, P.primary);
    c.rect(hx - 7, ey + 3, 4, 1, P.earInner);
    c.rect(hx + 4, ey + 3, 4, 1, P.earInner);
  } else if (shape === 1) {
    // Tall pointy ears (siamese / ragdoll).
    c.bitmap(hx - 7, ey, ['o.....o', 'oo...oo', 'oep.peo', '.pp.pp.'], {
      o: P.primary,
      e: P.earInner,
      p: P.accent,
    });
  } else {
    c.bitmap(hx - 8, ey, ['oo.....oo', 'oep...peo', '.pp...pp.'], {
      o: P.primary,
      e: P.earInner,
      p: P.accent,
    });
    c.rect(hx - 7, ey + 3, 14, 1, P.accent);
  }
  if (P.innerWedge) {
    c.set(hx - 6, ey + 1, P.innerWedge);
    c.set(hx - 2, ey + 1, P.innerWedge);
  }
}

/** Head anchor a pose puts its face on (also the marking face box). */
function poseAnchor(anim, frame) {
  const k = Math.min(frame, 2);
  if (anim === 'nap') return { hx: 16, hy: 29, torsoY: 39 };
  if (anim === 'pet') return { hx: 14 + k, hy: 17 - k, torsoY: 31 };
  return { hx: 16, hy: 14, torsoY: 27 };
}

/**
 * Draw one of the five new A2 poses. Each pose owns its torso (never the
 * standing `drawBody` silhouette), its head anchor and its prop limb.
 */
function newPose(c, P, anim, frame, coat, shape) {
  const t = frame % 2;
  const breathing = frame % 3;
  const { hx, hy, torsoY } = poseAnchor(anim, frame);
  if (anim === 'nap') {
    // Low sleeping loaf: no standing torso, no upright tail. The head rests
    // forward at y=29..43 with its ears above it, so the whole silhouette is
    // one low shape.
    c.ellipse(16, 40, 11, 5, P.primary);
    c.rect(7, 42, 18, 2, P.secondary);
    c.rect(20, 35, 5, 5, P.primary);
    c.rect(22, 34, 3, 2, P.secondary);
    c.rect(9, 41 + t, 9, 2, P.secondary);
    c.set(shape === 4 ? 23 : 10, 40 + t, P.highlight ?? P.accent);
  } else if (anim === 'pet') {
    // Crouched on the floor: an oval body, no standing legs; the head tilts
    // left as the cat leans into the hand under its chin.
    c.ellipse(15, 39, 9, 6, P.primary);
    c.rect(10, 42, 12, 2, P.secondary);
    c.rect(14, 42, 3, 1, P.belly);
    c.rect(21, 41, 5, 4, P.primary);
    c.rect(7, 38, 3, 3, P.secondary);
  } else {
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
  newHead(c, P, shape, hx, hy);
  // Breed markings: torso/ear/tail patches only, on fur that exists and
  // never inside the posed expression box.
  coatSignature(c, coat, frame, P, torsoY, { hx, hy });
  // Frame-to-frame accent so every 3/4-frame loop has motion even where a
  // breed patch collides with a pose prop.
  const accentX = anim === 'cook' ? 7 : anim === 'nap' ? 12 : 11;
  c.set(accentX + frame, anim === 'nap' ? 33 : 32, P.highlight ?? P.accent);

  let mode = 'open';
  if (anim === 'wave') {
    // One paw raised clear of the torso and tail, with a paw arm that bridges
    // back to the shoulder so the silhouette stays a single component.
    const wx = t ? 2 : 26;
    const wy = 22 - (frame % 3);
    c.rect(wx, wy, 3, 9, P.primary);
    c.rect(wx, wy - 1, 3, 2, sockOf(P));
    c.set(wx + 1, wy - 2, P.blush);
    c.rect(t ? wx + 3 : 22, wy + 6, t ? 7 : 4, 3, P.primary);
    c.bitmap(12, hy + 12, ['.i.', 'i.i'], { i: P.blush });
  } else if (anim === 'cook') {
    // Ladle shaft rises at x=24..25, outside the narrow torso; the pot sits
    // left of the rear leg so the counter never cuts the cat off. The paw is
    // drawn AFTER the markings so the grip is visible on every breed.
    c.rect(3, 40, 11, 4, 'woodMid');
    c.rect(5, 36, 8, 4, 'slate');
    c.rect(6, 35, 6, 1, 'steamWhite');
    c.rect(24, 17 + breathing, 2, 16, 'woodLight');
    c.ellipse(23, 34, 3, 2, 'steamWhite');
    for (let i = 0; i < 3; i++) c.set(6 + i * 3, 34 - ((frame + i) % 3), 'steamWhite');
    c.rect(22, 17 + breathing, 5, 4, P.primary);
    c.set(22, 17 + breathing, sockOf(P));
    c.set(24, 18 + breathing, P.blush);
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
  } else if (anim === 'pet') {
    // Hand cupping the chin from the right, heart bobbing above the head.
    c.rect(21, hy + 12, 5, 7, 'paperPink');
    c.ellipse(23, hy + 11, 3, 3, 'blossomPale');
    mode = 'happy';
    c.set(13 + frame, hy - 4, 'sakura');
    c.set(22, hy - 6 + t, 'paperPink');
    c.rect(10 + frame, 41, 2, 1, P.highlight);
  } else {
    // nap: closed eyes and a drifting zzz.
    mode = 'closed';
    c.rect(22 + Math.floor(frame / 2), hy - 3 + t, 3, 1, 'lavenderSleep');
    c.rect(24, hy - 5 + t, 2, 1, 'lavenderSleep');
    c.rect(10, 40, 12, 1, P.secondary);
    c.rect(13 + frame, 38 + t, 3, 1, P.highlight);
  }
  // Expression last: one muzzle, one nose, the pose's own eye shape.
  newFace(c, P, mode, hx, hy);
}

/** Belly row of the legacy poses on the new coats. */
const legacyTorsoY = (anim) =>
  anim === 'slurp' ? 32 : anim === 'sit' || anim === 'happy' || anim === 'sleepy' ? 31 : 26;

/** Build a single new-animation cat frame for any coat. */
export function buildA2CatFrame(coat, anim, frame) {
  const P = COATS_A2[coat] ?? PALETTE_MAP[coat];
  const c = new CanvasV2(W, H);
  if (NEW_ANIMS.includes(anim)) {
    // A sleeping loaf owns its wrapped tail; the generic upright/flick tail
    // would paint a standing tail beside the low body.
    if (anim !== 'nap') drawTail(c, anim, frame, P, P.tailShape ?? 0);
    newPose(c, P, anim, frame, coat, P.tailShape ?? 0);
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
  // Head silhouette only: legacyFace owns the muzzle and nose.
  drawHead(c, anim, frame, P, false);
  drawEars(c, anim, frame, P, P.earShape ?? 0);
  // Markings are torso/ear/tail only and carve out the expression box, so
  // they cannot land on an eye, muzzle or nose.
  coatSignature(c, coat, frame, P, legacyTorsoY(anim), { hx, hy });
  legacyFace(c, P, anim, frame, hx, hy);
  // Frame-varying belly breathing mark: some coat signatures (e.g. tuxedo's
  // bib) cover the leg line, so guarantee distinct pixels here.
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
