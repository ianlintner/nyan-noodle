/** Four waiting cats side by side on a phone: every one of them tappable and readable. */
import { describe, expect, it } from 'vitest';
import { computeViewport, NO_INSETS, ROOM_SIZES, roomZoom } from '../boot/viewport';
import { cameraScroll, crowdTarget, crowdZoom } from '../world/camera';
import { CAT_MIDDLE } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_TAIL_H } from './kit/bubble';
import { catTarget, planWorldTargets } from './worldTargets';
import {
  anchorsOf,
  catAt,
  edgeGap,
  fullHouse,
  HAIR,
  isIn,
  only,
  SCREENS,
  stageOf,
  TIERS,
  vp as desktop,
} from './worldTargetsFixture';

/** The phone sizes in the screen list. */
const PHONES = SCREENS.filter(([label]) => label.startsWith('phone'));
/** The shops that can seat four cats side by side (the cart has three stools). */
const FOUR_STOOLS = TIERS.filter((t) => fullHouse(t).day!.seats.length >= 4);

/** The camera the world uses for a crowd of waiting phones (see WorldScene.follow). */
const crowdCam = (
  tier: keyof typeof ROOM_SIZES,
  view: (typeof SCREENS)[number][1],
  seats: readonly number[],
  focus: number | null,
) => {
  const base = roomZoom(view, tier);
  const anchors = anchorsOf(tier);
  const waiting = seats.map((s) => {
    const f = anchors.seatFeet(s);
    return { x: f.x, y: f.y - CAT_MIDDLE };
  });
  const feet = focus === null ? null : anchors.seatFeet(focus);
  const centre = crowdTarget(
    view.stage,
    ROOM_SIZES[tier],
    crowdZoom(catTarget(view), view.effDpr, view.uiZoom, base),
    waiting,
    feet ? { x: feet.x, y: feet.y - CAT_MIDDLE } : null,
  );
  return cameraScroll(
    view.stage,
    ROOM_SIZES[tier],
    view.effDpr,
    centre ?? undefined,
    false,
    crowdZoom(catTarget(view), view.effDpr, view.uiZoom, base) > base
      ? crowdZoom(catTarget(view), view.effDpr, view.uiZoom, base)
      : undefined,
  );
};

describe('four waiting cats side by side on a phone', () => {
  it.each(PHONES)('%s: all four show their order and can be tapped', (label, view) => {
    for (const tier of FOUR_STOOLS) {
      const four = only(fullHouse(tier), [0, 1, 2, 3]);
      for (const focus of [null, 0, 1, 2, 3]) {
        const cam = crowdCam(tier, view, [0, 1, 2, 3], focus);
        const zones = planWorldTargets({
          state: four,
          cam,
          vp: view,
          anchors: anchorsOf(tier),
          focusedCatId: focus === null ? undefined : 100 + focus,
        }).zones;
        const at = `${label} ${tier} focus ${focus}`;
        expect(zones.map((z) => z.seat).sort(), at).toEqual([0, 1, 2, 3]);
        const stage = stageOf(view);
        for (const { seat, rect, bubble, tail } of zones) {
          // The tap box is on its own cat, is 44 CSS px or more, and stays inside the stage.
          const cat = catAt(tier, seat, cam, view);
          expect(isIn(cat, rect), `${at}: ${seat} on its cat`).toBe(true);
          expect(
            (rect.w * view.uiZoom) / view.effDpr,
            `${at}: ${seat} box 44 CSS px`,
          ).toBeGreaterThanOrEqual(44 - HAIR);
          for (const r of [rect, { ...bubble, h: BUBBLE_H + BUBBLE_TAIL_H }]) {
            expect(r.x, `${at}: inside`).toBeGreaterThanOrEqual(stage.x - HAIR);
            expect(r.y, `${at}: inside`).toBeGreaterThanOrEqual(stage.y - HAIR);
            expect(r.x + r.w, `${at}: inside`).toBeLessThanOrEqual(stage.x + stage.w + HAIR);
            expect(r.y + r.h, `${at}: inside`).toBeLessThanOrEqual(stage.y + stage.h + HAIR);
          }
          // The bubble points at its own cat.
          const atWall = cat.x < stage.x + 6 || cat.x > stage.x + stage.w - 6;
          expect(Math.abs(bubble.x + tail + 0.5 - cat.x), `${at}: points at ${seat}`).toBeLessThan(
            atWall ? 6 : 5,
          );
          // No other cat in the row is under this box.
          for (const other of [0, 1, 2, 3].filter((s) => s !== seat)) {
            const p = catAt(tier, other, cam, view);
            expect(isIn(p, rect), `${at}: ${seat} box over ${other}`).toBe(false);
          }
        }
        for (let i = 0; i < zones.length; i++)
          for (let j = i + 1; j < zones.length; j++) {
            const css = (edgeGap(zones[i]!.rect, zones[j]!.rect) * view.uiZoom) / view.effDpr;
            expect(css, `${at}: 8 CSS px between boxes`).toBeGreaterThanOrEqual(8 - HAIR);
          }
      }
    }
  });

  it('widens the view to fit four boxes when the fit zoom has no room', () => {
    // 390x844@3: four 30 UI px boxes plus 8 CSS px gaps do not fit over four stools at zoom 2.
    const view = computeViewport(390, 844, 3, NO_INSETS);
    const base = roomZoom(view, 'grand-hall');
    expect(base).toBe(2);
    expect(crowdZoom(catTarget(view), view.effDpr, view.uiZoom, base)).toBeGreaterThan(base);
    // A phone with room keeps its fit zoom.
    expect(crowdZoom(catTarget(desktop), desktop.effDpr, desktop.uiZoom, base)).toBe(base);
  });

  it.each(PHONES)('%s: a tap on a cat reaches the cat under the finger', (label, view) => {
    for (const tier of FOUR_STOOLS) {
      const four = only(fullHouse(tier), [0, 1, 2, 3]);
      for (const focus of [null, 0, 1, 2, 3]) {
        const cam = crowdCam(tier, view, [0, 1, 2, 3], focus);
        const zones = planWorldTargets({
          state: four,
          cam,
          vp: view,
          anchors: anchorsOf(tier),
          focusedCatId: focus === null ? undefined : 100 + focus,
        }).zones;
        for (const seat of [0, 1, 2, 3]) {
          const p = catAt(tier, seat, cam, view);
          const hit = zones.filter(({ rect }) => isIn(p, rect)).map((z) => z.seat);
          expect(hit, `${label} ${tier} focus ${focus} seat ${seat}`).toContain(seat);
        }
      }
    }
  });
});
