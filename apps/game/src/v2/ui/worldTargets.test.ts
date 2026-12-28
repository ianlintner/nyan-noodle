import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import type { ShopTierId } from '@nyan-noodle/sim';
import { computeViewport, NO_INSETS, ROOM_SIZES, type Rect } from '../boot/viewport';
import { cameraScroll } from '../world/camera';
import { CAT_MIDDLE, CAT_TOP, type RoomAnchors } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_TAIL_H, BUBBLE_W } from './kit/bubble';
import {
  catTarget,
  MAX_WORLD_CAT_TARGETS,
  MAX_WORLD_STAFF_TARGETS,
  planWorldTargets,
  worldToStageUi,
  type LiveState,
  type WorldZone,
} from './worldTargets';
import {
  anchorsOf,
  cameraOn,
  catAt,
  edgeGap,
  fullHouse,
  HAIR,
  isIn,
  only,
  plan,
  SCREENS,
  stageOf,
  TIERS,
  vp,
  type Viewport,
} from './worldTargetsFixture';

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

  /** Everything that has to be true of a plan, whatever the camera is doing. */
  const expectRules = (
    zones: readonly WorldZone[],
    tier: ShopTierId,
    view: Viewport,
    cam: ReturnType<typeof cameraOn>,
    seats: readonly number[],
    at: string,
  ): void => {
    const stage = stageOf(view);
    const target = catTarget(view);
    // A tap can miss the middle of a cat by half a CSS px, and an edge counts as inside.
    const miss = view.effDpr / 2 / view.uiZoom;
    expect(zones.length, at).toBeLessThanOrEqual(MAX_WORLD_CAT_TARGETS);
    for (const { rect, bubble, tail, seat: own } of zones) {
      for (const r of [rect, { ...bubble, h: BUBBLE_H + BUBBLE_TAIL_H }]) {
        expect(r.x, at).toBeGreaterThanOrEqual(stage.x - HAIR);
        expect(r.y, at).toBeGreaterThanOrEqual(stage.y - HAIR);
        expect(r.x + r.w, at).toBeLessThanOrEqual(stage.x + stage.w + HAIR);
        expect(r.y + r.h, at).toBeLessThanOrEqual(stage.y + stage.h + HAIR);
      }
      for (const seat of seats) {
        const cat = catAt(tier, seat, cam, view);
        if (seat === own) expect(isIn(cat, rect), `${at}: ${own} on its cat`).toBe(true);
        else if (isIn(cat, stage)) {
          const off = Math.max(
            Math.abs(cat.x - rect.x - target / 2),
            Math.abs(cat.y - rect.y - target / 2),
          );
          expect(off, `${at}: ${own} not on seat ${seat}`).toBeGreaterThanOrEqual(
            target / 2 + miss - HAIR,
          );
        }
      }
      const cat = catAt(tier, own, cam, view);
      const head = cat.y - ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / view.uiZoom;
      // Only the top of the stage may push a bubble down onto its cat.
      if (bubble.y > Math.ceil(stage.y))
        expect(bubble.y + BUBBLE_H + BUBBLE_TAIL_H, `${at}: free face`).toBeLessThanOrEqual(head);
      // It hangs over its cat. Next to a wall, the frame of the stage can cost it one UI px.
      expect(cat.x, `${at}: ${own} under its bubble`).toBeGreaterThan(bubble.x - 1);
      expect(cat.x, `${at}: ${own} under its bubble`).toBeLessThan(bubble.x + BUBBLE_W + 1);
      const atWall = cat.x < stage.x + 6 || cat.x > stage.x + stage.w - 6;
      expect(Math.abs(bubble.x + tail + 0.5 - cat.x), `${at}: points at it`).toBeLessThan(
        atWall ? 6 : 5,
      );
    }
    for (let i = 0; i < zones.length; i++)
      for (let j = i + 1; j < zones.length; j++) {
        const [a, b] = [zones[i]!, zones[j]!];
        const css = (edgeGap(a.rect, b.rect) * view.uiZoom) / view.effDpr;
        expect(css, `${at}: 8 CSS px between hit boxes`).toBeGreaterThanOrEqual(8 - HAIR);
        // On a phone every tap box is at least 44 CSS px on each side, too.
        if (view.size === 'phone') {
          const side = (a.rect.w * view.uiZoom) / view.effDpr;
          const tall = (b.rect.w * view.uiZoom) / view.effDpr;
          expect(Math.min(side, tall), `${at}: 44 CSS px box`).toBeGreaterThanOrEqual(44 - HAIR);
        }
        const [p, q] = [a, b].map(({ bubble }) => ({ ...bubble, h: BUBBLE_H + BUBBLE_TAIL_H }));
        expect(edgeGap(p!, q!), `${at}: bubbles stay readable`).toBeGreaterThanOrEqual(0);
      }
  };

  it.each(SCREENS)('%s keeps every rule in all five shops', (label, view) => {
    for (const tier of TIERS) {
      const state = fullHouse(tier);
      const seats = [...state.day!.seats.keys()];
      for (const focus of seats) {
        // Pan to each seat in turn, with the cat on it in focus.
        const cam = cameraOn(tier, view, focus);
        const zones = plan(tier, state, view, 100 + focus, cam);
        const at = `${label} ${tier} seat ${focus}`;
        expect(zones[0]?.seat, `${at}: the focused cat keeps its target`).toBe(focus);
        expectRules(zones, tier, view, cam, seats, at);
      }
    }
  });

  // Only a phone in the hand has a room that is larger than its picture.
  const handheld = SCREENS.filter(([label]) => label.startsWith('phone'));
  it.each(handheld)('%s keeps every rule while the camera is on its way', (label, view) => {
    for (const tier of TIERS) {
      const state = fullHouse(tier);
      const seats = [...state.day!.seats.keys()];
      const feet = seats.map((seat) => anchorsOf(tier).seatFeet(seat));
      let stops = 0;
      for (const from of seats)
        for (const to of [(from + 1) % seats.length, (from + 5) % seats.length])
          for (const way of [0.1, 0.35, 0.6, 0.85]) {
            const [a, b] = [feet[from]!, feet[to]!];
            const cam = cameraScroll(view.stage, ROOM_SIZES[tier], view.effDpr, {
              x: a.x + (b.x - a.x) * way,
              y: a.y + (b.y - a.y) * way,
            });
            const zones = plan(tier, state, view, 100 + to, cam);
            expectRules(zones, tier, view, cam, seats, `${label} ${tier} ${from} to ${to} ${way}`);
            stops++;
          }
      expect(stops).toBe(seats.length * 8);
    }
  });

  it('no target covers a cat at the rim of a moving picture', () => {
    // Seven frames into the way from seat 0 to seat 5, the middle of seat 7 is at the very rim.
    const phone = computeViewport(320, 480, 3, NO_INSETS, { largeUi: true });
    const state = fullHouse('grand-hall');
    const [a, b] = [0, 5].map((seat) => anchorsOf('grand-hall').seatFeet(seat));
    const stage = stageOf(phone);
    let rim = 0;
    for (let step = 0; step <= 400; step++) {
      const at = { x: a!.x + ((b!.x - a!.x) * step) / 400, y: a!.y + ((b!.y - a!.y) * step) / 400 };
      const cam = cameraScroll(phone.stage, ROOM_SIZES['grand-hall'], phone.effDpr, at);
      const zones = plan('grand-hall', state, phone, 105, cam);
      for (const [seat] of state.day!.seats.entries()) {
        const cat = catAt('grand-hall', seat, cam, phone);
        if (!isIn(cat, stage)) continue;
        const px = phone.uiZoom;
        if (Math.min(cat.x - stage.x, stage.x + stage.w - cat.x) * px < 2) rim++;
        const hit = zones.filter((z) => isIn(cat, z.rect)).map((z) => z.seat);
        expect(hit.filter((s) => s !== seat)).toEqual([]);
      }
    }
    expect(rim, 'cats at the rim come up').toBeGreaterThan(0);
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

  // Players furnish their own shops, so cats can also sit one above the other.
  it.each(SCREENS)('%s has room for two cats one above the other', (label, view) => {
    for (const cats of [2, 3, 4]) {
      const state = only(fullHouse('grand-hall'), [...Array(cats).keys()]);
      for (let x = 80; x < 112; x++) {
        const anchors: RoomAnchors = {
          ...anchorsOf('grand-hall'),
          seatFeet: (seat) => ({ x: x + 32 * (seat >> 1), y: 160 + 32 * (seat % 2) }),
        };
        const feet = anchors.seatFeet(0);
        const cam = cameraScroll(view.stage, ROOM_SIZES['grand-hall'], view.effDpr, feet);
        const plans = planWorldTargets({ state, cam, vp: view, anchors, focusedCatId: 100 });
        const [first, second] = plans.zones;
        const at = `${label} ${cats} cats at ${x}`;
        expect(second && [first!.seat, second.seat], at).toEqual([0, 1]);
        for (const { seat, bubble } of plans.zones) {
          const { x: middle } = worldToStageUi(anchors.seatFeet(seat), cam, view);
          expect(middle, `${at}: next to seat ${seat}`).toBeGreaterThan(bubble.x - 2 - HAIR);
          expect(middle, `${at}: next to seat ${seat}`).toBeLessThan(
            bubble.x + BUBBLE_W + 2 + HAIR,
          );
          const tall = (r: Rect): Rect => ({ ...r, h: BUBBLE_H + BUBBLE_TAIL_H });
          for (const other of plans.zones)
            if (other.seat !== seat)
              expect(edgeGap(tall(bubble), tall(other.bubble)), at).toBeGreaterThanOrEqual(0);
        }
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

/** The day with `n` hired stations (persistent staff ids 1..n). */
const withStaff = (state: LiveState, n = 2): LiveState => ({
  ...state,
  day: {
    ...state.day!,
    stations: Array.from({ length: n }, (_, i) => ({
      staffId: i + 1,
      role: (['broth', 'noodles', 'toppings', 'floor', 'all-round'] as const)[i]!,
      level: 1,
      pepUntilTick: -1,
      pepCooldownUntilTick: 0,
      busyUntilTick: -1,
    })),
  },
});
const planStaff =
  (
    tier: ShopTierId,
    state: LiveState,
    view: Viewport,
    extra: Partial<Parameters<typeof planWorldTargets>[0]> = {},
  ) =>
  (cam = cameraOn(tier, view)): readonly WorldZone[] =>
    planWorldTargets({
      state,
      cam,
      vp: view,
      anchors: anchorsOf(tier),
      readyStaffIds: [1, 2],
      ...extra,
    }).zones;
const staffAt = (
  tier: ShopTierId,
  idx: number,
  cam: ReturnType<typeof cameraOn>,
  view: Viewport,
) => {
  const feet = anchorsOf(tier).staffAnchor(idx);
  return worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, view);
};

describe('ready staff world targets (NN-G4.3)', () => {
  it.each(SCREENS)(
    '%s keeps U5 <= 12, U3 >= 8 CSS px with staff and cats together',
    (label, view) => {
      for (const tier of TIERS) {
        const state = withStaff(fullHouse(tier));
        const cam = cameraOn(tier, view, 0);
        const zones = planStaff(tier, state, view)(cam);
        const cats = zones.filter((z) => z.staffId === undefined);
        const staff = zones.filter((z) => z.staffId !== undefined);
        expect(cats.length, label).toBeLessThanOrEqual(MAX_WORLD_CAT_TARGETS);
        expect(staff.length, label).toBeLessThanOrEqual(MAX_WORLD_STAFF_TARGETS);
        expect(zones.length, `${label} ${tier}: U5 <= 12`).toBeLessThanOrEqual(12);
        for (let i = 0; i < zones.length; i++)
          for (let j = i + 1; j < zones.length; j++) {
            const css = (edgeGap(zones[i]!.rect, zones[j]!.rect) * view.uiZoom) / view.effDpr;
            expect(css, `${label} ${tier}: U3`).toBeGreaterThanOrEqual(8 - HAIR);
          }
        for (const z of staff)
          expect(
            isIn(staffAt(tier, z.staffIndex ?? 0, cam, view), z.rect),
            `${label} ${tier}`,
          ).toBe(true);
      }
    },
  );

  it('never puts a box over another cat or staff centre, either actor type', () => {
    for (const tier of ['ramen-bar', 'grand-hall'] as const) {
      for (const view of [
        vp,
        ...SCREENS.filter(([l]) => l.startsWith('phone')).map(([, v]) => v),
      ]) {
        const state = withStaff(fullHouse(tier));
        const cam = cameraOn(tier, view, 0);
        for (const z of planStaff(tier, state, view)(cam)) {
          for (const [i] of state.day!.seats.entries()) {
            const own = z.staffId === undefined && z.seat === i;
            if (!own)
              expect(isIn(catAt(tier, i, cam, view), z.rect), `${tier}: over cat ${i}`).toBe(false);
          }
          for (const i of [0, 1]) {
            if (z.staffIndex !== i)
              expect(isIn(staffAt(tier, i, cam, view), z.rect), `${tier}: over staff ${i}`).toBe(
                false,
              );
          }
        }
      }
    }
  });

  it('offers ready staff in a partially occupied room and on a scrolled view', () => {
    const tier = 'ramen-bar' as const;
    const cam = cameraOn(tier, vp, 0);
    const partial = planStaff(tier, withStaff(only(fullHouse(tier), [0, 1])), vp)(cam);
    const staff = partial.filter((z) => z.staffId !== undefined);
    expect(staff.length).toBeGreaterThan(0);
    for (const z of staff)
      expect(isIn(staffAt(tier, z.staffIndex ?? 0, cam, vp), z.rect)).toBe(true);
    // Far-scrolled: nothing on the stage, so no phantom targets.
    const away = { zoom: 2, scrollX: 900, scrollY: 900 };
    expect(planStaff(tier, withStaff(fullHouse(tier)), vp)(away)).toEqual([]);
  });

  it('caps on placed staff: a clipped first hire never hides a second', () => {
    const tier = 'ramen-bar' as const;
    const base = anchorsOf(tier);
    const onStage = base.staffAnchor(1);
    const anchors: RoomAnchors = {
      ...base,
      staffAnchor: (idx) =>
        idx === 0 ? { x: -10_000, y: -10_000 } : { x: onStage.x, y: onStage.y },
    };
    const cam = cameraOn(tier, vp, 0);
    const state = withStaff(only(fullHouse(tier), [0]), 2);
    const zones = planWorldTargets({ state, cam, vp, anchors, readyStaffIds: [1, 2] }).zones;
    expect(zones.filter((z) => z.staffId !== undefined).map((z) => z.staffId)).toEqual([2]);
  });
});
