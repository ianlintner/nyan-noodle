/** Four waiting cats side by side on a phone: every one of them tappable and readable. */
import { describe, expect, it } from 'vitest';
import { computeViewport, NO_INSETS, ROOM_SIZES, roomZoom } from '../boot/viewport';
import { cameraScroll, crowdNeedsPan, framesCrowd, fitCrowd } from '../world/camera';
import { CAT_MIDDLE } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_TAIL_H } from '../ui/kit/bubble';
import { crowdPlanZoom, planWorldTargets } from './worldTargets';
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
} from './worldTargetsFixture';

/** The phone sizes in the screen list. */
const PHONES = SCREENS.filter(([label]) => label.startsWith('phone'));
/** The shops that can seat four cats side by side (the cart has three stools). */
const FOUR_STOOLS = TIERS.filter((t) => fullHouse(t).day!.seats.length >= 4);

/**
 * The camera the world uses for a crowd of waiting cats on a phone (see WorldScene.follow):
 * widen the zoom for four waiting cats, never past the cover zoom; frame the focused cat
 * together with as many of its waiting neighbours as the picture holds, and where the
 * stage is narrower than one row of four box stools, pan to the cat being served.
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
  const state = only(fullHouse(tier), seats);
  const zoom = crowdPlanZoom({
    state,
    vp: view,
    anchors,
    room,
    base,
    focusedCatId: focus === null ? undefined : 100 + focus,
    seats,
  });
  const pans = crowdNeedsPan(view.stage, zoom, room);
  const anchor = focus ?? (pans ? (seats[0] ?? null) : null);
  const group = fitCrowd(
    view.stage,
    room,
    zoom,
    seats.map(mid),
    anchor === null ? null : mid(anchor),
  );
  const fits = room.w * zoom <= view.stage.w && room.h * zoom <= view.stage.h;
  const framed = group !== null || framesCrowd(zoom, base, view.stage, room) || pans;
  const follow = !(fits && !framed)
    ? (group ?? (focus === null ? undefined : mid(focus)))
    : undefined;
  return cameraScroll(view.stage, room, view.effDpr, follow, false, zoom > base ? zoom : undefined);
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

  it('widens the view only when the four boxes do not fit the fit zoom', () => {
    // 390x844@3: four 30 UI px boxes plus 8 CSS px gaps do not fit over four stools at zoom 2.
    const view = computeViewport(390, 844, 3, NO_INSETS);
    const hall = ROOM_SIZES['grand-hall'];
    const base = roomZoom(view, 'grand-hall');
    expect(base).toBe(2);
    const four = only(fullHouse('grand-hall'), [0, 1, 2, 3]);
    const zoom = crowdPlanZoom({
      state: four,
      vp: view,
      anchors: anchorsOf('grand-hall'),
      room: hall,
      base,
      seats: [0, 1, 2, 3],
    });
    expect(zoom).toBeGreaterThan(base);
    // A phone that shows the whole room at a zoom that already separates the boxes keeps
    // that zoom: the planner places all four and no camera move is needed.
    const low = computeViewport(375, 667, 2, NO_INSETS, { quality: 'low' });
    expect(low.stage.w / 64).toBeGreaterThan(4);
    for (const tier of ['stall', 'small-shop'] as const) {
      expect(
        crowdPlanZoom({
          state: only(fullHouse(tier), [0, 1, 2, 3]),
          vp: low,
          anchors: anchorsOf(tier),
          room: ROOM_SIZES[tier],
          base: roomZoom(low, tier),
          seats: [0, 1, 2, 3],
        }),
        `375x667 low ${tier} keeps its fit zoom`,
      ).toBe(roomZoom(low, tier));
    }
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
