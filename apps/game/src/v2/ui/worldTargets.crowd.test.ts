/** Four waiting cats side by side on a phone: every one of them tappable and readable. */
import { describe, expect, it } from 'vitest';
import { computeViewport, NO_INSETS, ROOM_SIZES, roomZoom } from '../boot/viewport';
import { cameraScroll, fitCrowd } from '../world/camera';
import { catMiddle } from './crowdFrame';
import { BUBBLE_H, BUBBLE_TAIL_H } from '../ui/kit/bubble';
import { crowdPlanCamera, planWorldTargets } from './worldTargets';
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
/** The low-quality 2x phones, at both interface sizes (a different uiZoom and effDpr). */
const LOW_PHONES: readonly (readonly [string, (typeof SCREENS)[number][1]])[] = (
  [
    ['390x844@3 low', 390, 844, 3],
    ['390x844@2 low', 390, 844, 2],
    ['375x667@2 low', 375, 667, 2],
    ['360x640@3 low', 360, 640, 3],
    ['412x915@2.6 low', 412, 915, 2.6],
  ] as const
).flatMap(([label, w, h, dpr]) =>
  [false, true].map((largeUi): readonly [string, (typeof SCREENS)[number][1]] => [
    `${label}${largeUi ? ' large' : ''}`,
    computeViewport(w, h, dpr, NO_INSETS, { quality: 'low', largeUi }),
  ]),
);
/** The phones that can show the four stools of a row at once. */
const FOUR_ON_SCREEN = [
  ...PHONES,
  ...LOW_PHONES.filter(([label]) => label !== '375x667@2 low large'),
];
/** The one phone that cannot: 375 device px wide at uiZoom 3. Three 30 UI px boxes with
 * 8 CSS px gaps need 98 device px per stool, 64 texels pitch needs zoom 2, and zoom 2
 * shows 187 texels = three stools. No zoom holds four there; the focused cat keeps its box. */
const NARROW_LOW = LOW_PHONES.find(([label]) => label === '375x667@2 low large')!;
/** The shops that can seat four cats side by side (the cart has three stools). */
const FOUR_STOOLS = TIERS.filter((t) => fullHouse(t).day!.seats.length >= 4);

/**
 * The camera the world uses for a crowd of waiting cats on a phone: `crowdPlanCamera`
 * keeps the fit zoom when the planner holds every waiting cat there, else the first
 * wider zoom that does, else the fit zoom with the camera panning to the focused cat.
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
  const planned = crowdPlanCamera({
    state: only(fullHouse(tier), seats),
    vp: view,
    anchors,
    room,
    base,
    focusedCatId: focus === null ? undefined : 100 + focus,
    waiting: seats.map((seat) => catMiddle(anchors.seatFeet(seat))),
    focus: focus === null ? null : catMiddle(anchors.seatFeet(focus)),
    seats,
  });
  return cameraScroll(
    view.stage,
    room,
    view.effDpr,
    planned.follow,
    false,
    planned.zoom > base ? planned.zoom : undefined,
  );
};

describe('four waiting cats side by side on a phone', () => {
  it.each([NARROW_LOW])(
    '%s: keeps the focused cat and as many neighbours as the stage holds',
    (label, view) => {
      for (const tier of FOUR_STOOLS) {
        for (const focus of [null, 0, 1, 2, 3]) {
          const cam = crowdCam(tier, view, [0, 1, 2, 3], focus);
          const zones = planWorldTargets({
            state: only(fullHouse(tier), [0, 1, 2, 3]),
            cam,
            vp: view,
            anchors: anchorsOf(tier),
            focusedCatId: focus === null ? undefined : 100 + focus,
          }).zones;
          const at = `${label} ${tier} focus ${focus}`;
          // No zoom holds all four here: the focused cat always keeps its box (the
          // camera pans to it), and at least one neighbour keeps theirs.
          expect(zones.length, at).toBeGreaterThanOrEqual(2);
          if (focus !== null)
            expect(
              zones.map((z) => z.seat),
              at,
            ).toContain(focus);
          for (const { seat, rect } of zones) {
            expect(isIn(catAt(tier, seat, cam, view), rect), `${at}: ${seat} on its cat`).toBe(
              true,
            );
          }
        }
      }
    },
  );

  it.each(FOUR_ON_SCREEN)('%s: all four show their order and can be tapped', (label, view) => {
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

  it('keeps the fit zoom whenever the planner already holds all four there', () => {
    // 390x844@2 low quality: the fit zoom shows the whole room and the planner holds four
    // boxes there (0/1/2/3). Zooming in to the cover zoom narrows the picture to seats
    // 2/3 only, so the camera must stay at the fit zoom (a 390x844@2 low phone that zoomed
    // to 2 dropped three waiting cats' tap boxes).
    const low = computeViewport(390, 844, 2, NO_INSETS, { quality: 'low' });
    for (const tier of ['stall', 'small-shop', 'ramen-bar', 'grand-hall'] as const) {
      const cam = crowdCam(tier, low, [0, 1, 2, 3], null);
      expect(cam.zoom, `${tier} 390x844@2 low keeps the fit zoom`).toBe(roomZoom(low, tier));
      const zones = planWorldTargets({
        state: only(fullHouse(tier), [0, 1, 2, 3]),
        cam,
        vp: low,
        anchors: anchorsOf(tier),
      }).zones;
      expect(zones.map((z) => z.seat).sort(), `${tier} 390x844@2 low`).toEqual([0, 1, 2, 3]);
    }
    // 375x667@2 low quality: same - the fit zoom (1) holds all four.
    const small = computeViewport(375, 667, 2, NO_INSETS, { quality: 'low' });
    for (const tier of ['stall', 'small-shop', 'ramen-bar', 'grand-hall'] as const) {
      expect(crowdCam(tier, small, [0, 1, 2, 3], null).zoom, `${tier} 375x667@2 low`).toBe(
        roomZoom(small, tier),
      );
    }
    // 390x844@3: the fit zoom 2 does not hold four 30 UI px boxes over four stools, so the
    // camera widens and frames the row.
    const view = computeViewport(390, 844, 3, NO_INSETS);
    expect(crowdCam('grand-hall', view, [0, 1, 2, 3], null).zoom).toBeGreaterThan(
      roomZoom(view, 'grand-hall'),
    );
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
