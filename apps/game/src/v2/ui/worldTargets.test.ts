import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { defaultItems, type live, type ShopTierId } from '@nyan-noodle/sim';
import { DEFAULT_CHOICE, LiveBridge } from '../meta/liveBridge';
import { NO_INSETS, ROOM_SIZES, computeViewport, type Rect } from '../boot/viewport';
import { cameraScroll, crowdSeatWindow, crowdZoom } from '../world/camera';
import { CAT_MIDDLE, CAT_TOP, roomAnchorsFor } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_W, bubbleAt } from './kit/bubble';
import {
  MAX_WORLD_CAT_TARGETS,
  planWorldTargets,
  worldToStageUi,
  type LiveState,
  type WorldZone,
} from './worldTargets';

type CatVisit = ReturnType<typeof live.startDay>['cats'][number];
type Viewport = ReturnType<typeof computeViewport>;
const VIEWPORTS: readonly (readonly [string, number, number, number])[] = [
  ['phone-portrait', 390, 844, 3],
  ['phone-android', 360, 640, 3],
  ['phone-small', 320, 480, 3],
  ['phone-landscape', 844, 390, 3],
  ['tablet-portrait', 820, 1180, 2],
  ['desktop-1366', 1366, 768, 1],
  ['desktop-1920', 1920, 1080, 1],
  ['desktop-2560', 2560, 1440, 1],
];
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

describe('worldTargets', () => {
  it('projects world feet exactly once into stage UI space', () => {
    const cam = { zoom: 2, scrollX: 40, scrollY: 12 };
    expect(worldToStageUi({ x: 100, y: 80 }, cam, vp)).toEqual({
      x: (vp.stage.x + 120) / vp.uiZoom,
      y: (vp.stage.y + 136) / vp.uiZoom,
    });
  });

  it('gives a full Grand Hall exactly four targets, not one per stool', () => {
    const state = fullHouse('grand-hall');
    expect(state.day!.seats).toHaveLength(18);
    expect(plan('grand-hall', state)).toHaveLength(MAX_WORLD_CAT_TARGETS);
  });

  it.each(VIEWPORTS)(
    '%s keeps targets apart, on stage and on their own cat in all five shops',
    (label, w, h, dpr) => {
      const view = computeViewport(w, h, dpr, NO_INSETS);
      const stage: Rect = {
        x: view.stage.x / view.uiZoom,
        y: view.stage.y / view.uiZoom,
        w: view.stage.w / view.uiZoom,
        h: view.stage.h / view.uiZoom,
      };
      for (const tier of TIERS) {
        const state = fullHouse(tier);
        for (let seat = 0; seat < state.day!.seats.length; seat++) {
          // Pan to each seat in turn, with the cat on it in focus.
          const cam = cameraOn(tier, view, seat);
          const zones = plan(tier, state, view, 100 + seat, cam);
          const at = `${label} ${tier} seat ${seat}`;
          expect(zones.length, at).toBeLessThanOrEqual(MAX_WORLD_CAT_TARGETS);
          expect(zones[0]?.seat, `${at}: the focused cat keeps its target`).toBe(seat);
          for (const { rect, seat: own } of zones) {
            expect(rect.x, at).toBeGreaterThanOrEqual(stage.x);
            expect(rect.y, at).toBeGreaterThanOrEqual(stage.y);
            expect(rect.x + rect.w, at).toBeLessThanOrEqual(stage.x + stage.w);
            expect(rect.y + rect.h, at).toBeLessThanOrEqual(stage.y + stage.h);
            const cat = catAt(tier, own, cam, view);
            expect(Math.abs(cat.x - (rect.x + 15)), at).toBeLessThanOrEqual(15);
            expect(Math.abs(cat.y - (rect.y + 15)), at).toBeLessThanOrEqual(15);
          }
          for (let i = 0; i < zones.length; i++)
            for (let j = i + 1; j < zones.length; j++) {
              const [a, b] = [zones[i]!.rect, zones[j]!.rect];
              const css = (edgeGap(a, b) * view.uiZoom) / view.effDpr;
              expect(css, `${at}: 8 CSS px between hit boxes`).toBeGreaterThanOrEqual(8);
              const [p, q] = [zones[i]!, zones[j]!].map((z) => bubbleOf(z, stage));
              expect(edgeGap(p!, q!), `${at}: bubbles stay readable`).toBeGreaterThanOrEqual(0);
            }
        }
      }
    },
  );

  it.each(VIEWPORTS)('%s hangs every bubble over the head, not the face', (_label, w, h, dpr) => {
    const view = computeViewport(w, h, dpr, NO_INSETS);
    const [x, y, sw, sh] = [view.stage.x, view.stage.y, view.stage.w, view.stage.h].map(
      (v) => v / view.uiZoom,
    ) as [number, number, number, number];
    const stage: Rect = { x, y, w: sw, h: sh };
    for (const tier of TIERS) {
      const cam = cameraOn(tier, view);
      const height = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / view.uiZoom;
      for (const z of plan(tier, fullHouse(tier), view, 100, cam)) {
        const bubble = bubbleOf(z, stage);
        const head = z.rect.y + z.rect.h / 2 - height;
        // Only the top edge of the stage may push a bubble down onto its cat.
        if (bubble.y > stage.y) expect(bubble.y + bubble.h, tier).toBeLessThanOrEqual(head + 1);
      }
    }
  });

  it('never lets a shifted target cover the middle of another cat', () => {
    const view = computeViewport(360, 640, 3, NO_INSETS);
    const state = fullHouse('grand-hall');
    for (let seat = 0; seat < 18; seat++) {
      const cam = cameraOn('grand-hall', view, seat);
      for (const { rect, seat: own } of plan('grand-hall', state, view, 100 + seat, cam))
        for (let other = 0; other < 18; other++) {
          if (other === own) continue;
          const p = catAt('grand-hall', other, cam, view);
          const covers =
            p.x > rect.x && p.x < rect.x + rect.w && p.y > rect.y && p.y < rect.y + rect.h;
          expect(covers, `target of seat ${own} over the cat on seat ${other}`).toBe(false);
        }
    }
  });

  it('orders by focus, then tip, then longest wait, then everyone else', () => {
    // Eating cats still carry the wait they had before being served.
    const state = fullHouse('grand-hall', (seat) => {
      if (seat === 12) return { waitTicks: 0 }; // its order went up this very tick
      if (seat === 14) return { waitTicks: 90 };
      if (seat === 16) return { state: 'eating', served: true, pendingTip: 4 };
      return { state: 'eating', served: true, waitTicks: 200 };
    });
    expect(plan('grand-hall', state, vp, 103).map((z) => z.seat)).toEqual([3, 16, 14, 12]);
  });

  it('has no target or bubble for a cat that is still walking in or queueing', () => {
    const state = fullHouse('stall', (seat) => ({
      state: seat === 0 ? 'walkingIn' : seat === 1 ? 'queued' : 'waiting',
    }));
    expect(plan('stall', state).map((z) => z.seat)).toEqual([2, 3]);
  });

  it('clips scrolled-off seats out of the target list', () => {
    const away = { zoom: 2, scrollX: 900, scrollY: 900 };
    expect(plan('grand-hall', fullHouse('grand-hall'), vp, undefined, away)).toEqual([]);
  });

  // Four stools side by side: every waiting cat keeps its own readable order
  // and a separate tap target on every phone size, including the Grand Hall.
  it.each(VIEWPORTS.filter(([label]) => label.startsWith('phone-')))(
    '%s gives four adjacent waiting cats four targets and four bubbles',
    (label, w, h, dpr) => {
      const view = computeViewport(w, h, dpr, NO_INSETS);
      const stage: Rect = {
        x: view.stage.x / view.uiZoom,
        y: view.stage.y / view.uiZoom,
        w: view.stage.w / view.uiZoom,
        h: view.stage.h / view.uiZoom,
      };
      for (const tier of TIERS) {
        const base = fullHouse(tier);
        if (base.day!.seats.length < 4) continue;
        const cats = base.day!.cats.slice(0, 4);
        const state = { ...base, day: { ...base.day!, cats, seats: cats.map((c) => c.id) } };
        const anchors = anchorsOf(tier);
        const points = [0, 1, 2, 3].map((s) => anchors.seatFeet(s));
        const goal = {
          x: points.reduce((sum, p) => sum + p.x, 0) / 4,
          y: points.reduce((sum, p) => sum + p.y, 0) / 4 - CAT_MIDDLE,
        };
        const baseZoom = Math.min(
          Math.floor(view.stage.w / ROOM_SIZES[tier].w),
          Math.floor(view.stage.h / ROOM_SIZES[tier].h),
          Math.ceil((20 * view.effDpr) / 32),
        );
        const zoom = crowdZoom(Math.max(1, baseZoom), view.effDpr, 4);
        const cam = cameraScroll(view.stage, ROOM_SIZES[tier], view.effDpr, goal, false, zoom);
        const zones = plan(tier, state, view, 100, cam);
        expect(
          zones.map((z) => z.seat),
          `${label} ${tier}`,
        ).toEqual([0, 1, 2, 3]);
        for (const zone of zones) {
          const bubble = bubbleOf(zone, stage);
          expect(bubble.x, `${label} ${tier} seat ${zone.seat}`).toBeGreaterThanOrEqual(stage.x);
          expect(bubble.x + bubble.w, `${label} ${tier} seat ${zone.seat}`).toBeLessThanOrEqual(
            stage.x + stage.w,
          );
          const cat = catAt(tier, zone.seat, cam, view);
          expect(
            Math.abs(cat.x - (bubble.x + BUBBLE_W / 2)),
            `${label} ${tier}`,
          ).toBeLessThanOrEqual(BUBBLE_W / 2);
        }
        for (let i = 0; i < zones.length; i++)
          for (let j = i + 1; j < zones.length; j++) {
            const css = (edgeGap(zones[i]!.rect, zones[j]!.rect) * view.uiZoom) / view.effDpr;
            expect(css, `${label} ${tier}: 8 CSS px between hit boxes`).toBeGreaterThanOrEqual(8);
            expect(
              edgeGap(bubbleOf(zones[i]!, stage), bubbleOf(zones[j]!, stage)),
              `${label} ${tier}: bubbles stay readable`,
            ).toBeGreaterThanOrEqual(0);
          }
      }
    },
  );

  // The focused cat must never be pushed off stage by crowd framing: when a
  // fifth cat joins the row, the camera follows the window containing it.
  it.each(VIEWPORTS.filter(([label]) => label.startsWith('phone-')))(
    '%s keeps the focused cat on stage when five cats wait',
    (label, w, h, dpr) => {
      const view = computeViewport(w, h, dpr, NO_INSETS);
      for (const tier of TIERS) {
        const base = fullHouse(tier);
        if (base.day!.seats.length < 5) continue;
        const cats = base.day!.cats.slice(0, 5);
        const state = {
          ...base,
          day: {
            ...base.day!,
            cats,
            seats: cats.map((c) => c.id),
            counter: { ...base.day!.counter, focusCatId: cats[4]!.id },
          },
        };
        const anchors = anchorsOf(tier);
        const seatOf = (cat: (typeof cats)[number]) => state.day.seats.indexOf(cat.id);
        const window = crowdSeatWindow(cats.map(seatOf), seatOf(cats[4]!));
        expect(window, `${label} ${tier}`).toEqual([1, 2, 3, 4]);
        const points = window.map((s) => anchors.seatFeet(s));
        const goal = {
          x: points.reduce((sum, p) => sum + p.x, 0) / 4,
          y: points.reduce((sum, p) => sum + p.y, 0) / 4 - CAT_MIDDLE,
        };
        const baseZoom = Math.min(
          Math.floor(view.stage.w / ROOM_SIZES[tier].w),
          Math.floor(view.stage.h / ROOM_SIZES[tier].h),
          Math.ceil((20 * view.effDpr) / 32),
        );
        const zoom = crowdZoom(Math.max(1, baseZoom), view.effDpr, 5);
        const cam = cameraScroll(view.stage, ROOM_SIZES[tier], view.effDpr, goal, false, zoom);
        const zones = plan(tier, state, view, cats[4]!.id, cam);
        expect(
          zones.map((z) => z.seat),
          `${label} ${tier}`,
        ).toContain(4);
      }
    },
  );
});
