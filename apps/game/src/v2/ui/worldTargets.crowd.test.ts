import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { defaultItems, type live, type ShopTierId } from '@nyan-noodle/sim';
import { DEFAULT_CHOICE, LiveBridge } from '../meta/liveBridge';
import { NO_INSETS, ROOM_SIZES, computeViewport, roomZoom, type Rect } from '../boot/viewport';
import { cameraScroll, crowdFocusTarget, crowdSeatWindow, crowdZoom } from '../world/camera';
import { CAT_MIDDLE, CAT_TOP, roomAnchorsFor } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_W, bubbleAt } from './kit/bubble';
import {
  catTarget,
  CAT_TARGET,
  planWorldTargets,
  worldToStageUi,
  type LiveState,
  type WorldZone,
} from './worldTargets';

type CatVisit = ReturnType<typeof live.startDay>['cats'][number];
type Viewport = ReturnType<typeof computeViewport>;
const TIERS: readonly ShopTierId[] = ['cart', 'stall', 'small-shop', 'ramen-bar', 'grand-hall'];
const vp = computeViewport(1920, 1080, 1, NO_INSETS);

/** A service day with every stool taken; `over` adjusts the cat on each seat. */
function fullHouse(
  tier: ShopTierId,
  over: (seat: number) => Partial<CatVisit> = () => ({}),
): LiveState {
  const bridge = new LiveBridge({ v2: true, room: tier } as never, { previewRoom: tier });
  bridge.startDay(DEFAULT_CHOICE);
  const state = bridge.getState();
  const cats = state.day!.seats.map((_, seat): CatVisit => ({
    id: 100 + seat,
    seat,
    state: 'waiting',
    stateSinceTick: 0,
    waitTicks: 10,
    petCooldownTicks: 0,
    recipeId: 'shoyu',
    firmness: 'regular',
    requiredToppings: [],
    pendingTip: 0,
    served: false,
    regularIndex: null,
    ...over(seat),
  }));
  return { ...state, day: { ...state.day!, cats, seats: cats.map((c) => c.id) } };
}

const anchorsOf = (tier: ShopTierId) => roomAnchorsFor(tier, defaultItems(tier));
const cameraOn = (tier: ShopTierId, view: Viewport, seat = 0) =>
  cameraScroll(view.stage, ROOM_SIZES[tier], view.effDpr, anchorsOf(tier).seatFeet(seat));
const plan = (
  tier: ShopTierId,
  state: LiveState,
  view: Viewport = vp,
  focusedCatId?: number,
  cam = cameraOn(tier, view),
): readonly WorldZone[] =>
  planWorldTargets({ state, cam, vp: view, anchors: anchorsOf(tier), focusedCatId }).zones;
/** Where the middle of the cat on `seat` is drawn, in UI px. */
const catAt = (
  tier: ShopTierId,
  seat: number,
  cam: ReturnType<typeof cameraOn>,
  view: Viewport,
) => {
  const feet = anchorsOf(tier).seatFeet(seat);
  return worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, view);
};
const bubbleOf = (z: WorldZone, stage: Rect): Rect => ({
  ...bubbleAt(z.bubbleFrom, stage),
  w: BUBBLE_W,
  h: BUBBLE_H,
});
/** Clear space between two rectangles, edge to edge; negative means overlap. */
const edgeGap = (a: Rect, b: Rect): number =>
  Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));

/** The camera exactly as WorldScene.follow produces it for a waiting crowd. */
const phoneCamera = (
  tier: ShopTierId,
  view: Viewport,
  waitingSeats: readonly number[],
  focusSeat: number | null,
) => {
  const anchors = anchorsOf(tier);
  const base = roomZoom(view, tier);
  const zoom = crowdZoom(base, view.effDpr, waitingSeats.length);
  const window = crowdSeatWindow([...waitingSeats], focusSeat);
  const points = window.map((s) => anchors.seatFeet(s));
  const focus = focusSeat === null ? null : anchors.seatFeet(focusSeat);
  const goal = crowdFocusTarget(view.stage, ROOM_SIZES[tier], zoom, points, focus, view.effDpr);
  return cameraScroll(view.stage, ROOM_SIZES[tier], view.effDpr, goal, false, zoom);
};

const PHONES: readonly {
  label: string;
  w: number;
  h: number;
  dpr?: number;
  quality?: boolean;
  largeUi?: boolean;
}[] = [
  { label: '320x480', w: 320, h: 480 },
  { label: '320x568', w: 320, h: 568 },
  { label: '360x640', w: 360, h: 640 },
  { label: '360x740', w: 360, h: 740 },
  { label: '375x667', w: 375, h: 667 },
  { label: '390x844', w: 390, h: 844 },
  { label: '412x915', w: 412, h: 915 },
  { label: '430x932', w: 430, h: 932 },
  { label: '844x390', w: 844, h: 390 },
  { label: 'low quality', w: 390, h: 844, quality: true },
  { label: 'large UI', w: 390, h: 844, largeUi: true },
];
const viewFor = (phone: (typeof PHONES)[number]): Viewport =>
  computeViewport(phone.w, phone.h, phone.dpr ?? 3, NO_INSETS, {
    quality: phone.quality ? 'low' : 'high',
    largeUi: Boolean(phone.largeUi),
  });

describe('four waiting cats with the production camera', () => {
  it.each(PHONES)(
    '$label: every seat keeps a target and a 44 px tap box with each cat in focus',
    (phone) => {
      const view = viewFor(phone);
      const size = catTarget(view);
      expect((size * view.uiZoom) / view.effDpr, `${phone.label} CSS px`).toBeGreaterThanOrEqual(
        44,
      );
      const stage: Rect = {
        x: view.stage.x / view.uiZoom,
        y: view.stage.y / view.uiZoom,
        w: view.stage.w / view.uiZoom,
        h: view.stage.h / view.uiZoom,
      };
      for (const tier of TIERS) {
        if (tier === 'cart') continue;
        for (const focus of [0, 1, 2, 3]) {
          const seats = [0, 1, 2, 3];
          const cam = phoneCamera(tier, view, seats, focus);
          const state = fullHouse(tier, (seat) =>
            seats.includes(seat) ? { waitTicks: 10 } : { state: 'eating', served: true },
          );
          const zones = plan(tier, state, view, 100 + focus, cam);
          expect(
            [...zones.map((z) => z.seat)].sort((a, b) => a - b),
            `${phone.label} ${tier} focus ${focus}`,
          ).toEqual(seats);
          for (const z of zones) {
            expect(z.rect.w, `${phone.label} ${tier} box width`).toBe(size);
            const cat = catAt(tier, z.seat, cam, view);
            expect(
              Math.abs(cat.x - z.pointerAt.x) + Math.abs(cat.y - z.pointerAt.y),
              `${phone.label} ${tier} pointer on its cat`,
            ).toBeLessThan(0.001);
            // A tap on the cat must land on that cat's own registered box,
            // even when the box had to slide aside for crowding.
            expect(
              z.pointerAt.x >= z.rect.x &&
                z.pointerAt.x <= z.rect.x + z.rect.w &&
                z.pointerAt.y >= z.rect.y &&
                z.pointerAt.y <= z.rect.y + z.rect.h,
              `${phone.label} ${tier} pointer inside its own target`,
            ).toBe(true);
            expect(
              Math.abs(z.pointerAt.x - (z.rect.x + z.rect.w / 2)) +
                Math.abs(z.pointerAt.y - (z.rect.y + z.rect.h / 2)),
              `${phone.label} ${tier} pointer within half a box of its centre`,
            ).toBeLessThanOrEqual(size / 2 + 0.001);
            const bubble = bubbleOf(z, stage);
            expect(bubble.x, `${phone.label} ${tier} bubble contained`).toBeGreaterThanOrEqual(
              stage.x,
            );
            expect(
              bubble.x + bubble.w,
              `${phone.label} ${tier} bubble contained`,
            ).toBeLessThanOrEqual(stage.x + stage.w);
          }
          for (let i = 0; i < zones.length; i++)
            for (let j = i + 1; j < zones.length; j++) {
              expect(
                (edgeGap(zones[i]!.rect, zones[j]!.rect) * view.uiZoom) / view.effDpr,
                `${phone.label} ${tier} clear space between targets`,
              ).toBeGreaterThanOrEqual(8);
              expect(
                edgeGap(bubbleOf(zones[i]!, stage), bubbleOf(zones[j]!, stage)),
                `${phone.label} ${tier} separate bubbles`,
              ).toBeGreaterThanOrEqual(0);
            }
        }
      }
    },
  );

  it('keeps the pointer tip above the cat head on fractional DPR', () => {
    // The raise is computed in whole UI px; on a phone where effDpr/uiZoom is
    // fractional, a rounding error must not put the bubble body on the face.
    for (const phone of [...PHONES, { label: 'fractional dpr', w: 390, h: 844, dpr: 2.5 }]) {
      const view = viewFor(phone as (typeof PHONES)[number]);
      const stage: Rect = {
        x: view.stage.x / view.uiZoom,
        y: view.stage.y / view.uiZoom,
        w: view.stage.w / view.uiZoom,
        h: view.stage.h / view.uiZoom,
      };
      for (const tier of ['stall', 'grand-hall'] as const) {
        const cam = phoneCamera(tier, view, [0, 1, 2, 3], 3);
        const state = fullHouse(tier, (seat) =>
          seat < 4 ? { waitTicks: 10 } : { state: 'eating', served: true },
        );
        for (const z of plan(tier, state, view, 103, cam)) {
          const bubble = bubbleOf(z, stage);
          if (bubble.y <= stage.y) continue; // clamped to the stage top
          const head =
            catAt(tier, z.seat, cam, view).y - ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / view.uiZoom;
          expect(bubble.y + bubble.h, `${phone.label} ${tier} seat ${z.seat}`).toBeLessThanOrEqual(
            head + 1,
          );
        }
      }
    }
  });

  it('keeps a focused waiting cat when a row-break shop fills up around it', () => {
    // Grand Hall seat 8 starts the next row: averaging crowd positions (or a
    // window that ignores focus) pushes it off stage as more cats wait.
    const view = viewFor(PHONES[5]!);
    const focus = 8;
    for (const waiting of [
      [4, 5, 8],
      [4, 5, 6, 8],
      [4, 5, 6, 7, 8],
    ]) {
      const cam = phoneCamera('grand-hall', view, waiting, focus);
      const state = fullHouse('grand-hall', (seat) =>
        waiting.includes(seat) ? { waitTicks: 10 } : { state: 'eating', served: true },
      );
      const zones = plan('grand-hall', state, view, 100 + focus, cam);
      expect(
        zones.map((z) => z.seat),
        `waiting ${waiting.join(',')}`,
      ).toContain(focus);
      expect(zones[0]?.seat, `waiting ${waiting.join(',')} focus first`).toBe(focus);
    }
  });

  it('never shrinks a phone tap target below 44 CSS px, including low quality', () => {
    expect(CAT_TARGET).toBe(30);
    for (const phone of PHONES) {
      const view = viewFor(phone);
      expect((catTarget(view) * view.uiZoom) / view.effDpr, phone.label).toBeGreaterThanOrEqual(44);
    }
  });
});
