import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { defaultItems, type live, type ShopTierId } from '@nyan-noodle/sim';
import { DEFAULT_CHOICE, LiveBridge } from '../meta/liveBridge';
import { computeViewport, NO_INSETS, ROOM_SIZES, type Rect } from '../boot/viewport';
import { cameraScroll } from '../world/camera';
import { CAT_MIDDLE, CAT_TOP, roomAnchorsFor } from '../world/roomAnchors';
import type { Box, Pair } from './arrange';
import { canArrange } from './arrangeOracle';
import { BUBBLE_H, BUBBLE_TAIL_H, BUBBLE_W } from './kit/bubble';
import {
  CAT_TARGET,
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
/** Every screen at both sizes of the interface. */
const SCREENS = VIEWPORTS.flatMap(([label, w, h, dpr]) =>
  [false, true].map((largeUi): readonly [string, Viewport] => [
    label + (largeUi ? ' large' : ''),
    computeViewport(w, h, dpr, NO_INSETS, { largeUi }),
  ]),
);
/** Dividing device px by the UI zoom is not exact. */
const HAIR = 1e-6;
const stageOf = ({ stage, uiZoom }: Viewport): Rect => ({
  x: stage.x / uiZoom,
  y: stage.y / uiZoom,
  w: stage.w / uiZoom,
  h: stage.h / uiZoom,
});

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

/** The same day with cats on these seats only. */
const only = (state: LiveState, keep: readonly number[]): LiveState => ({
  ...state,
  day: {
    ...state.day!,
    seats: state.day!.seats.map((id, seat) => (keep.includes(seat) ? id : null)),
    cats: state.day!.cats.filter((c) => keep.includes(c.seat!)),
  },
});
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
/** The middle of a cat is on the stage, by half a CSS px or more. */
const inView = (cat: { readonly x: number; readonly y: number }, view: Viewport): boolean => {
  const [stage, by] = [stageOf(view), Math.ceil(view.effDpr / 2) / view.uiZoom - HAIR];
  return (
    cat.x >= stage.x + by &&
    cat.x <= stage.x + stage.w - by &&
    cat.y >= stage.y + by &&
    cat.y <= stage.y + stage.h - by
  );
};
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

  it.each(SCREENS)('%s keeps every rule in all five shops', (label, view) => {
    const stage = stageOf(view);
    // A tap can miss the middle of a cat by half a CSS px, and an edge counts as inside.
    const miss = view.effDpr / 2 / view.uiZoom;
    for (const tier of TIERS) {
      const state = fullHouse(tier);
      const seats = state.day!.seats.map((_, seat) => seat);
      for (const focus of seats) {
        // Pan to each seat in turn, with the cat on it in focus.
        const cam = cameraOn(tier, view, focus);
        const zones = plan(tier, state, view, 100 + focus, cam);
        const at = `${label} ${tier} seat ${focus}`;
        expect(zones.length, at).toBeLessThanOrEqual(MAX_WORLD_CAT_TARGETS);
        expect(zones[0]?.seat, `${at}: the focused cat keeps its target`).toBe(focus);
        for (const { rect, bubble, tail, seat: own } of zones) {
          for (const r of [rect, { ...bubble, h: BUBBLE_H + BUBBLE_TAIL_H }]) {
            expect(r.x, at).toBeGreaterThanOrEqual(stage.x - HAIR);
            expect(r.y, at).toBeGreaterThanOrEqual(stage.y - HAIR);
            expect(r.x + r.w, at).toBeLessThanOrEqual(stage.x + stage.w + HAIR);
            expect(r.y + r.h, at).toBeLessThanOrEqual(stage.y + stage.h + HAIR);
          }
          for (const seat of seats) {
            const cat = catAt(tier, seat, cam, view);
            const off = Math.max(
              Math.abs(cat.x - rect.x - CAT_TARGET / 2),
              Math.abs(cat.y - rect.y - CAT_TARGET / 2),
            );
            const edge = CAT_TARGET / 2;
            if (seat === own)
              expect(off, `${at}: on its cat`).toBeLessThanOrEqual(edge - miss + HAIR);
            else if (cat.x > stage.x && cat.x < stage.x + stage.w && cat.y > stage.y)
              expect(off, `${at}: not on seat ${seat}`).toBeGreaterThanOrEqual(edge + miss - HAIR);
          }
          const cat = catAt(tier, own, cam, view);
          const head = cat.y - ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / view.uiZoom;
          // Only the top of the stage may push a bubble down onto its cat.
          if (bubble.y > Math.ceil(stage.y))
            expect(bubble.y + BUBBLE_H + BUBBLE_TAIL_H, `${at}: free face`).toBeLessThanOrEqual(
              head,
            );
          expect(Math.abs(bubble.x + tail + 0.5 - cat.x), `${at}: points at it`).toBeLessThan(6.5);
        }
        for (let i = 0; i < zones.length; i++)
          for (let j = i + 1; j < zones.length; j++) {
            const [a, b] = [zones[i]!, zones[j]!];
            const css = (edgeGap(a.rect, b.rect) * view.uiZoom) / view.effDpr;
            expect(css, `${at}: 8 CSS px between hit boxes`).toBeGreaterThanOrEqual(8 - HAIR);
            const [p, q] = [a, b].map(({ bubble }) => ({ ...bubble, h: BUBBLE_H + BUBBLE_TAIL_H }));
            expect(edgeGap(p!, q!), `${at}: bubbles stay readable`).toBeGreaterThanOrEqual(0);
          }
      }
    }
  });

  // On a phone with the large interface three do not fit next to a wall in every shop.
  const roomy = SCREENS.filter(([label]) => !/^phone.*large$/.test(label));
  it.each(roomy)('%s shows the order of three cats side by side', (label, view) => {
    for (const tier of TIERS.filter((t) => t !== 'cart')) {
      const three = only(fullHouse(tier), [0, 1, 2]);
      for (const focus of [0, 1, 2])
        for (const seat of [0, 1]) {
          const zones = plan(tier, three, view, 100 + focus, cameraOn(tier, view, seat));
          expect(zones.map((z) => z.seat).sort(), `${label} ${tier}`).toEqual([0, 1, 2]);
        }
    }
  });

  it.each(SCREENS)('%s leaves a cat out only when there is no room for it', (label, view) => {
    // The rules once more, in device px, for a check that does not use the planner's own maths.
    const { stage, uiZoom, effDpr } = view;
    const half = (CAT_TARGET / 2) * uiZoom;
    const miss = Math.ceil(effDpr / 2);
    const step = 2 * half + Math.ceil(8 * effDpr);
    let out = 0;
    for (const tier of TIERS)
      for (const gone of [[], [1, 3, 6, 9, 11, 14], [0, 2, 5, 7, 8, 12]]) {
        const full = fullHouse(tier);
        const state = only(
          full,
          [...full.day!.seats.keys()].filter((s) => !gone.includes(s)),
        );
        for (const { seat: focus } of state.day!.cats) {
          const cam = cameraOn(tier, view, focus!);
          const zones = plan(tier, state, view, 100 + focus!, cam);
          const head = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / uiZoom;
          const cats = state
            .day!.cats.map(({ seat }) => ({ seat: seat!, ...catAt(tier, seat!, cam, view) }))
            .filter((c) => inView(c, view))
            // All of them wait equally long: the focused one comes first, then by seat.
            .sort((a, b) => Number(b.seat === focus) - Number(a.seat === focus) || a.seat - b.seat)
            .map((c) => ({
              seat: c.seat,
              x: Math.round(c.x * uiZoom),
              y: Math.round(c.y * uiZoom),
              bubble: Math.max(Math.ceil(stageOf(view).y), Math.round(c.y - head - 21)),
            }));
          const boxes = cats.map(({ x, y }): Box => ({
            at: { x, y },
            min: {
              x: Math.max(stage.x + half, x - half + miss),
              y: Math.max(stage.y + half, y - half + miss),
            },
            max: {
              x: Math.min(stage.x + stage.w - half, x + half - miss),
              y: Math.min(stage.y + stage.h - half, y + half - miss),
            },
          }));
          const kept: number[] = [];
          for (const [i, cat] of cats.entries()) {
            if (kept.length === MAX_WORLD_CAT_TARGETS) break;
            const got = zones.some((z) => z.seat === cat.seat);
            if (!got) {
              out++;
              const all = [...kept, i];
              const pairs = all.flatMap((c, box): Pair[] => [
                ...cats
                  .filter((o) => o !== cats[c])
                  .map((other): Pair => ({
                    box,
                    other,
                    ways: [{ x: half + miss }, { y: half + miss }],
                  })),
                ...all.slice(0, box).map((o, other): Pair => {
                  // Bubbles at one height have to be side by side.
                  const level = Math.abs(cats[c]!.bubble - cats[o]!.bubble) < 20;
                  const x = level ? BUBBLE_W * uiZoom : 0;
                  return { box, other, ways: [{ x: step }, { x, y: step }] };
                }),
              ]);
              expect(
                canArrange(
                  all.map((c) => boxes[c]!),
                  pairs,
                ),
                `${label} ${tier} focus ${focus}: room for seat ${cat.seat}`,
              ).toBe(false);
            } else kept.push(i);
          }
        }
      }
    // On small screens this has to come up, or the test shows nothing.
    if (label.startsWith('phone')) expect(out).toBeGreaterThan(0);
  });

  it('finds the arrangements that placing one cat after the other missed', () => {
    const phone = computeViewport(360, 640, 3, NO_INSETS, { largeUi: true });
    const three = only(fullHouse('small-shop'), [0, 1, 2]);
    expect(plan('small-shop', three, phone, 100).map((z) => z.seat)).toEqual([0, 1, 2]);
  });

  it.each([
    ['ramen-bar', 320, 480],
    ['grand-hall', 320, 480],
    ['grand-hall', 360, 640],
  ] as const)('a tap on the middle of a cat in the %s never picks another one', (tier, w, h) => {
    const view = computeViewport(w, h, 3, NO_INSETS, { largeUi: true });
    const state = fullHouse(tier);
    for (const [seat] of state.day!.seats.entries()) {
      const cam = cameraOn(tier, view, seat);
      const zones = plan(tier, state, view, 100 + seat, cam);
      for (const [other] of state.day!.seats.entries()) {
        const p = catAt(tier, other, cam, view);
        // Phaser's own test: a point on the edge of a rectangle is inside.
        const hit = zones.filter(
          ({ rect: r }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h,
        );
        expect(hit.map((z) => z.seat).filter((s) => s !== other)).toEqual([]);
      }
    }
  });

  it('goes by the middle of a cat at the rim of the stage', () => {
    const phone = computeViewport(360, 640, 3, NO_INSETS);
    const alone = only(fullHouse('grand-hall'), [0]);
    const feet = anchorsOf('grand-hall').seatFeet(0);
    const from = (texels: number) =>
      plan('grand-hall', alone, phone, undefined, {
        zoom: 2,
        scrollX: feet.x - texels,
        scrollY: feet.y - CAT_MIDDLE - 100,
      });
    // Half of it is in view: the target stays on the stage and still covers its middle.
    expect(from(12).map((z) => z.seat)).toEqual([0]);
    expect(from(12)[0]!.rect.x).toBeCloseTo(stageOf(phone).x);
    // Less than half of it is in view.
    expect(from(-4)).toEqual([]);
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
});
