/** Four waiting cats side by side on a phone: every one of them tappable and readable. */
import { describe, expect, it } from 'vitest';
import { computeViewport, NO_INSETS, ROOM_SIZES, roomZoom } from '../boot/viewport';
import { cameraScroll, coverZoom, crowdZoom, fitCrowd } from '../world/camera';
import { CAT_MIDDLE } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_TAIL_H } from '../ui/kit/bubble';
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
/** Whether a 320 px wide phone shows the four stools of a row at once (192 CSS px stage). */
const oneRow = (view: (typeof SCREENS)[number][1]): boolean => view.stage.w / view.uiZoom >= 240;

/**
 * The camera the world uses for a crowd of waiting cats on a phone (see WorldScene.follow):
 * widen the zoom for four waiting cats, never past the cover zoom, and frame the focused
 * cat together with as many of its waiting neighbours as the picture holds.
 */
const crowdCam = (
  tier: keyof typeof ROOM_SIZES,
  view: (typeof SCREENS)[number][1],
  seats: readonly number[],
  focus: number | null,
) => {
  const room = ROOM_SIZES[tier];
  const base = roomZoom(view, tier);
  const anchors = anchorsOf(tier);
  const mid = (seat: number) => {
    const f = anchors.seatFeet(seat);
    return { x: f.x, y: f.y - CAT_MIDDLE };
  };
  const zoom = crowdZoom(catTarget(view), view.effDpr, view.uiZoom, base, view.stage, room);
  const group = fitCrowd(
    view.stage,
    room,
    zoom,
    seats.map(mid),
    focus === null ? null : mid(focus),
  );
  const fits = room.w * zoom <= view.stage.w && room.h * zoom <= view.stage.h;
  const framed = group !== null || (zoom > base && zoom >= coverZoom(view.stage, room));
  const follow = !(fits && !framed)
    ? (group ?? (focus === null ? undefined : mid(focus)))
    : undefined;
  return cameraScroll(view.stage, room, view.effDpr, follow, false, zoom > base ? zoom : undefined);
};

describe('four waiting cats side by side on a phone', () => {
  it.each(PHONES)('%s: all four show their order and can be tapped', (label, view) => {
    for (const tier of FOUR_STOOLS) {
      // The 320 px phone shows three of the four stools of a row at once (192 CSS px of
      // stage, 48 CSS px per stool); a wider phone shows all four.
      if (!oneRow(view)) continue;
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

  it('widens the view only when the four boxes do not fit the fit zoom', () => {
    // 390x844@3: four 30 UI px boxes plus 8 CSS px gaps do not fit over four stools at zoom 2.
    const view = computeViewport(390, 844, 3, NO_INSETS);
    const hall = ROOM_SIZES['grand-hall'];
    const base = roomZoom(view, 'grand-hall');
    expect(base).toBe(2);
    const zoom = crowdZoom(catTarget(view), view.effDpr, view.uiZoom, base, view.stage, hall);
    expect(zoom).toBeGreaterThan(base);
    // The cover zoom is the ceiling: more zoom shows less of the row, not more boxes.
    expect(zoom).toBeLessThanOrEqual(coverZoom(view.stage, hall));
    // A phone with room keeps its fit zoom (desktop sizes never widen).
    expect(
      crowdZoom(catTarget(desktop), desktop.effDpr, desktop.uiZoom, base, view.stage, hall),
    ).toBe(base);
    // 375x667@2 low quality: the stage at zoom 1 is already more than four pitches wide,
    // so the Small Shop keeps zoom 1 and all four boxes (widening to 2 lost one).
    const low = computeViewport(375, 667, 2, NO_INSETS, { quality: 'low' });
    expect(view.stage.w / 64).toBeGreaterThan(5);
    expect(low.stage.w / 64).toBeGreaterThan(4);
    expect(coverZoom(low.stage, ROOM_SIZES['small-shop'])).toBe(1);
    expect(
      crowdZoom(catTarget(low), low.effDpr, low.uiZoom, 1, low.stage, ROOM_SIZES['small-shop']),
    ).toBe(1);
    // A narrow stage that is only four pitches wide still widens: the boxes need more.
    const narrow = { x: 0, y: 0, w: 288, h: 328 };
    expect(narrow.w / 64).toBeLessThan(5);
    expect(crowdZoom(30, 2, 3, 1, narrow, { w: 288, h: 288 })).toBe(2);
  });

  it('frames the focused cat even when a longer run of waiting cats sits elsewhere', () => {
    // Seats 0, 1, 2 and 15 in the Grand Hall: the longest run that fits at the fit zoom is
    // [0, 1, 2], but the focused cat 15 is on the far side of the room and must stay in
    // the picture (the picture then centres on 15, not on the longer run).
    const view = computeViewport(390, 844, 3, NO_INSETS);
    const hall = ROOM_SIZES['grand-hall'];
    for (const focus of [7, 15]) {
      const cam = crowdCam('grand-hall', view, [0, 1, 2, focus], focus);
      const zones = planWorldTargets({
        state: only(fullHouse('grand-hall'), [0, 1, 2, focus]),
        cam,
        vp: view,
        anchors: anchorsOf('grand-hall'),
        focusedCatId: 100 + focus,
      }).zones;
      expect(zones.map((z) => z.seat)).toContain(focus);
      const stage = stageOf(view);
      const cat = catAt('grand-hall', focus, cam, view);
      expect(cat.x).toBeGreaterThanOrEqual(stage.x);
      expect(cat.x).toBeLessThanOrEqual(stage.x + stage.w);
    }
    // Nothing to frame returns null.
    expect(fitCrowd(view.stage, hall, 3, [], null)).toBeNull();
  });

  it.each(PHONES)('%s: a tap on a cat reaches the cat under the finger', (label, view) => {
    for (const tier of FOUR_STOOLS) {
      if (!oneRow(view)) continue;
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
