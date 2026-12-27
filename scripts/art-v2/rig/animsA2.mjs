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

/** Eyes/muzzle for legacy poses on new coats (mirrors coats.mjs poseFace). */
function legacyFace(c, P, anim, frame, hx, hy) {
  c.rect(hx - 3, hy + 10, 8, 3, P.muzzle);
  c.set(hx, hy + 10, P.nose);
  if (anim === 'sit' || anim === 'happy') {
    if (anim === 'sit') {
      c.rect(hx - 5, hy + 6, 3, 4, P.eye);
      c.rect(hx + 3, hy + 6, 3, 4, P.eye);
      c.set(hx - 4, hy + 6, P.highlight);
      c.set(hx + 4, hy + 6, P.highlight);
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
    c.rect(hx - 5, hy + 6, 3, 4, P.eye);
    c.rect(hx + 3, hy + 6, 3, 4, P.eye);
    c.set(hx - 4, hy + 6, P.highlight);
    c.set(hx + 4, hy + 6, P.highlight);
    if (anim === 'idle' && frame === 2) {
      c.rect(hx - 5, hy + 7, 3, 1, P.primary);
      c.rect(hx + 3, hy + 7, 3, 1, P.primary);
    }
  }
}

/** Draw one of the five new A2 poses with clear limbs and prop silhouettes. */
function newPose(c, P, anim, frame, coat) {
  const t = frame % 2;
  const hy = 14;
  // Body: standing or crouched depending on pose.
  if (anim === 'nap') {
    // Curled sleeping loaf: low ellipse, tail wrapped around the front.
    c.ellipse(16, 38, 11, 6, P.primary);
    c.rect(7, 40, 18, 3, P.secondary);
    c.ellipse(16, 35, 8, 4, P.primary);
    c.rect(10, 41, 13, 1, P.highlight);
  } else {
    drawBody(c, 'idle', frame, P);
    c.rect(9, 33, 4, 11, P.primary);
    c.rect(18, 33, 4, 11, P.secondary);
    c.rect(9, 43, 4, 2, P.gold);
    c.rect(18, 43, 4, 2, P.gold);
  }
  // Head + ears for every new pose.
  c.ellipse(17, 15, 10, 8, P.primary);
  c.rect(9, 21, 15, 5, P.primary);
  c.rect(9, 25, 15, 2, P.secondary);
  c.rect(13, 28, 8, 3, P.muzzle);
  c.set(16, 28, P.nose);

  if (anim === 'wave') {
    // One paw raised high, alternating side on odd frames; visible paw pads.
    const wx = frame % 2 ? 6 : 24;
    const wy = 22 - (frame % 3);
    c.rect(wx, wy, 4, 9, P.primary);
    c.ellipse(wx + 2, wy - 1, 3, 3, P.secondary);
    c.set(wx + 1, wy - 2, P.blush);
    c.rect(11, 20, 3, 2, P.eye);
    c.rect(19, 20, 3, 2, P.eye);
    c.bitmap(12, 26, ['.i.', 'i.i'], { i: P.blush });
  } else if (anim === 'cook') {
    // Chef action: one paw grips a ladle over a steaming pot on the counter.
    c.rect(6, 40, 20, 4, 'woodMid');
    c.rect(9, 36, 12, 4, 'slate');
    c.rect(10, 35, 10, 1, 'steamWhite');
    c.rect(22, 17 + t, 2, 15, 'woodLight');
    c.ellipse(20, 33, 4, 2, 'steamWhite');
    c.rect(11, 31, 3, 2, P.primary);
    c.set(14, 30, P.secondary);
    for (let i = 0; i < 3; i++) c.set(12 + i * 4, 34 - ((frame + i) % 3), 'steamWhite');
    c.rect(11, 20, 3, 2, P.eye);
    c.rect(19, 20, 3, 2, P.eye);
  } else if (anim === 'carry') {
    // Bowl held in front with both paws; broth and noodle silhouette readable.
    c.ellipse(16, 37, 8, 4, 'brothGold');
    c.rect(9, 35, 14, 4, 'woodMid');
    c.rect(12, 34, 8, 2, 'cream');
    c.set(16, 35, 'chiliRed');
    c.rect(8, 34, 3, 4, P.primary);
    c.rect(21, 34, 3, 4, P.secondary);
    c.rect(11 + (frame % 2), 30 + Math.floor(frame / 2), 2, 1, 'steamWhite');
    c.rect(11, 20, 3, 2, P.eye);
    c.rect(19, 20, 3, 2, P.eye);
  } else if (anim === 'pet') {
    // Crouched, head tilted into an offered hand; hearts float above.
    c.rect(9, 34, 14, 8, P.primary);
    c.rect(11, 39, 10, 2, P.belly);
    c.rect(23, 32, 4, 7, 'paperPink');
    c.ellipse(24, 31, 3, 3, 'blossomPale');
    c.rect(11, 20, 3, 2, P.eye);
    c.rect(19, 20, 3, 2, P.eye);
    c.set(13 + frame, 11, 'sakura');
    c.set(21, 10 + t, 'paperPink');
    c.rect(10 + frame, 41, 2, 1, P.highlight);
  } else {
    // nap: closed eyes, tiny zzz and a tucked tail.
    c.rect(11, 22, 3, 1, P.dark);
    c.rect(19, 22, 3, 1, P.dark);
    c.rect(21, 12 + t, 3, 1, 'lavenderSleep');
    c.rect(23, 10 + t, 2, 1, 'lavenderSleep');
    c.rect(11, 43, 10, 1, P.dark);
    // Frame-varying breathing mark keeps the loop seam (f2 -> f0) distinct.
    c.rect(13 + frame, 34 + (frame % 2), 3, 1, P.highlight);
  }
  // Signature markings always drawn last so each breed stays identifiable.
  // newPose only handles the five new animations, all centred at hx=16/hy=14.
  coatSignature(c, coat, frame, P, hy, 16);
}

/** Build a single new-animation cat frame for any coat. */
export function buildA2CatFrame(coat, anim, frame) {
  const P = COATS_A2[coat] ?? PALETTE_MAP[coat];
  const c = new CanvasV2(W, H);
  if (NEW_ANIMS.includes(anim)) {
    drawTail(c, anim, frame, P, P.tailShape ?? 0);
    drawEars(c, anim, frame, P, P.earShape ?? 0);
    newPose(c, P, anim, frame, coat);
    return applyOutline(c).toImage();
  }
  // Legacy anim on a new coat: reuse the rig layers, then stamp identity.
  const seated = anim === 'sit' || anim === 'happy' || anim === 'sleepy';
  const hx = headX(anim, frame);
  const hy = headY(anim, frame);
  drawTail(c, seated ? 'slurp' : anim, frame, P, P.tailShape ?? (anim === 'sleepy' ? 2 : 0));
  if (seated) {
    c.ellipse(16, 35, 8, 7, P.primary);
    c.rect(11, 38, 10, 3, P.secondary);
    c.rect(12, 40, 3, 2, P.belly);
    c.rect(18, 40, 3, 2, P.belly);
  } else {
    drawBody(c, anim, frame, P);
  }
  // Pattern belongs to the torso, not the animation: seated coats need their
  // stripes/patches too, otherwise calico/siamese/ragdoll lose their identity.
  drawPattern(c, anim, frame, P);
  drawHead(c, anim, frame, P);
  drawEars(c, anim, frame, P, P.earShape ?? 0);
  legacyFace(c, P, anim, frame, hx, hy);
  coatSignature(c, coat, frame, P, hy, hx);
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
