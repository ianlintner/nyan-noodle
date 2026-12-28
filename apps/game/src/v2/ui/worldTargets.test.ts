import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { defaultItems, type live, type ShopTierId } from '@nyan-noodle/sim';
import { DEFAULT_CHOICE, LiveBridge } from '../meta/liveBridge';
import { computeViewport, NO_INSETS, ROOM_SIZES, type Rect } from '../boot/viewport';
import { cameraScroll } from '../world/camera';
import { CAT_MIDDLE, CAT_TOP, roomAnchorsFor, type Point } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_W, bubbleAt } from './kit/bubble';
import {
  MAX_WORLD_CAT_TARGETS,
  MAX_WORLD_STAFF_TARGETS,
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
        if (bubble.y > stage.y) expect(bubble.y + bubble.h, tier).toBeLessThanOrEqual(head);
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

  it('includes up to two ready staff targets alongside the cat targets', () => {
    const state = fullHouse('ramen-bar');
    const withStaff = {
      ...state,
      day: {
        ...state.day!,
        stations: [0, 1].map((i) => ({
          staffId: i + 1,
          role: 'broth',
          level: 1,
          pepUntilTick: -1,
          pepCooldownUntilTick: 0,
          busyUntilTick: -1,
        })),
      },
    } as unknown as LiveState;
    const zones = planWorldTargets({
      state: withStaff,
      cam: cameraOn('ramen-bar', vp),
      vp,
      anchors: anchorsOf('ramen-bar'),
      focusedCatId: 100,
      readyStaffIds: [1, 2],
    }).zones;
    expect(zones.filter((z) => z.staffId !== undefined)).toHaveLength(MAX_WORLD_STAFF_TARGETS);
    expect(zones.filter((z) => z.staffId === undefined)).toHaveLength(MAX_WORLD_CAT_TARGETS);
    expect(zones.filter((z) => z.staffId !== undefined).map((z) => z.staffId)).toEqual([1, 2]);
    for (let i = 0; i < zones.length; i++)
      for (let j = i + 1; j < zones.length; j++) {
        const css = (edgeGap(zones[i]!.rect, zones[j]!.rect) * vp.uiZoom) / vp.effDpr;
        expect(css, 'U3: combined cat + staff gap').toBeGreaterThanOrEqual(8);
      }
  });

  it.each(['ramen-bar', 'grand-hall'] as const)(
    'keeps combined targets spaced in a partially occupied, scrolled %s',
    (tier) => {
      const view = computeViewport(1366, 768, 1, NO_INSETS);
      const state = fullHouse(tier, (seat) => (seat % 3 === 0 ? { state: 'queued' } : {}));
      const withStaff = {
        ...state,
        day: {
          ...state.day!,
          stations: [0, 1].map((i) => ({
            staffId: i + 1,
            role: 'broth',
            level: 1,
            pepUntilTick: -1,
            pepCooldownUntilTick: 0,
            busyUntilTick: -1,
          })),
        },
      } as unknown as LiveState;
      const cam = cameraOn(tier, view, 1);
      const zones = planWorldTargets({
        state: withStaff,
        cam,
        vp: view,
        anchors: anchorsOf(tier),
        readyStaffIds: [1, 2],
      }).zones;
      expect(zones.length).toBeLessThanOrEqual(12); // U5
      const stage = {
        x: view.stage.x / view.uiZoom,
        y: view.stage.y / view.uiZoom,
        w: view.stage.w / view.uiZoom,
        h: view.stage.h / view.uiZoom,
      };
      const centers: Point[] = [
        ...state.day!.cats.map((_c, seat) => catAt(tier, seat, cam, view)),
        ...[0, 1].map((i) => {
          const feet = anchorsOf(tier).staffAnchor(i);
          return worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, view);
        }),
      ];
      for (const z of zones) {
        expect(z.rect.x).toBeGreaterThanOrEqual(stage.x);
        expect(z.rect.x + z.rect.w).toBeLessThanOrEqual(stage.x + stage.w);
      }
      for (let i = 0; i < zones.length; i++) {
        for (let j = i + 1; j < zones.length; j++)
          expect(
            (edgeGap(zones[i]!.rect, zones[j]!.rect) * view.uiZoom) / view.effDpr,
          ).toBeGreaterThanOrEqual(8);
        for (const center of centers) {
          const own =
            zones[i]!.staffId === undefined
              ? catAt(tier, zones[i]!.seat, cam, view)
              : (() => {
                  const feet = anchorsOf(tier).staffAnchor(zones[i]!.staffIndex ?? 0);
                  return worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, view);
                })();
          if (Math.abs(center.x - own.x) < 0.01 && Math.abs(center.y - own.y) < 0.01) continue;
          const covers =
            center.x > zones[i]!.rect.x &&
            center.x < zones[i]!.rect.x + zones[i]!.rect.w &&
            center.y > zones[i]!.rect.y &&
            center.y < zones[i]!.rect.y + zones[i]!.rect.h;
          expect(covers, 'a target covers another actor').toBe(false);
        }
      }
    },
  );

  it.each(VIEWPORTS)(
    'keeps U5 <= 12 and U3 >= 8 CSS px with staff active on all viewports (%s)',
    ([name, width, height, dpr]) => {
      const view = computeViewport(Number(width), Number(height), Number(dpr), NO_INSETS);
      for (const tier of ['ramen-bar', 'grand-hall'] as const) {
        const base = fullHouse(tier);
        const state = {
          ...base,
          day: {
            ...base.day!,
            stations: [1, 2].map((staffId) => ({
              staffId,
              role: 'broth',
              level: 1,
              pepUntilTick: -1,
              pepCooldownUntilTick: 0,
              busyUntilTick: -1,
            })),
          },
        } as unknown as LiveState;
        const cam = cameraOn(tier, view, 1);
        const zones = planWorldTargets({
          state,
          cam,
          vp: view,
          anchors: anchorsOf(tier),
          readyStaffIds: [1, 2],
        }).zones;
        expect(zones.length, `${name} ${tier} U5`).toBeLessThanOrEqual(12);
        for (let i = 0; i < zones.length; i++)
          for (let j = i + 1; j < zones.length; j++)
            expect(
              (edgeGap(zones[i]!.rect, zones[j]!.rect) * view.uiZoom) / view.effDpr,
              `${name} ${tier} U3`,
            ).toBeGreaterThanOrEqual(8);
      }
    },
  );
});
