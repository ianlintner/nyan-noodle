/** World-space -> stage-UI targeting helpers shared by UiScene and target tests.
 * Extracted from UiScene.ts to keep both files under the 400 LOC cap. */
import type { Rect, ViewportModel } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';
import { CAT_MIDDLE, CAT_TOP, type RoomAnchors } from '../world/roomAnchors';
import { arrange, type Box, type Pair, type Spot, type Way } from './arrange';
import { cameraScroll, type FollowTarget } from '../world/camera';
import { crowdCameraAt, crowdFrame } from './crowdFrame';
import type { RoomBounds } from '../world/camera';
import {
  BUBBLE_H,
  BUBBLE_TAIL_H,
  BUBBLE_W,
  bubbleAt,
  bubbleOver,
  tailAt,
  TAIL_INSET,
} from './kit/bubble';

export type LiveState = ReturnType<LiveBridge['getState']>;
type CatVisit = NonNullable<LiveState['day']>['cats'][number];

export type WorldCamera = {
  readonly zoom: number;
  readonly scrollX: number;
  readonly scrollY: number;
};
/** At most four world-space cat targets, even in the 18-seat Grand Hall. */
export const MAX_WORLD_CAT_TARGETS = 4;
/** NN-G4.3: at most two ready-to-pep staff targets share the same pass. */
export const MAX_WORLD_STAFF_TARGETS = 2;
/** Every cat target is one 30x30 UI px square. */
export const CAT_TARGET = 30;
/** On a phone a tap target must be at least this many CSS px on each side. */
export const PHONE_TARGET_CSS = 44;

/**
 * The side of a cat target in UI px: 30 on desktop, and on a phone the smallest whole
 * number of UI px that is at least 44 CSS px, so a low-quality phone (fewer device
 * pixels per UI px) gets a larger box instead of a box under the finger's reach.
 */
export function catTarget(vp: Pick<ViewportModel, 'size' | 'effDpr' | 'uiZoom'>): number {
  if (vp.size !== 'phone') return CAT_TARGET;
  return Math.max(CAT_TARGET, Math.ceil((PHONE_TARGET_CSS * vp.effDpr) / vp.uiZoom));
}
/** Free space between two targets, in CSS px. */
const GAP_CSS = 8;
/**
 * How far a bubble reaches past the middle of its cat, in UI px, best first: far enough for
 * the pointer to end on the cat, just over it, or right beside it.
 */
const BUBBLE_PAST = [TAIL_INSET, 0, -2] as const;

/** Exact device-pixel -> UI transform (single projection, never double-applied). */
export function worldToStageUi(
  world: { readonly x: number; readonly y: number },
  cam: WorldCamera,
  vp: Pick<ViewportModel, 'stage' | 'uiZoom'>,
): { readonly x: number; readonly y: number } {
  const devX = vp.stage.x + (world.x - cam.scrollX) * cam.zoom;
  const devY = vp.stage.y + (world.y - cam.scrollY) * cam.zoom;
  return { x: devX / vp.uiZoom, y: devY / vp.uiZoom };
}

export type WorldZone = {
  readonly seat: number;
  readonly catId: number;
  /** NN-G4.3: set for a ready staff target, in place of a customer cat. */
  readonly staffId?: number;
  /** Station position (0-based), used only to find the world anchor. */
  readonly staffIndex?: number;
  /** The hit box, over the middle of the cat. */
  readonly rect: Rect;
  /** The body of the order bubble, over the head of the cat; whole UI px. */
  readonly bubble: Rect;
  /** Where the pointer of the bubble ends, from the left edge of its body. */
  readonly tail: number;
};
/** A cat on its stool with its middle in the picture. */
type Seated = {
  readonly seat: number;
  readonly cat: CatVisit;
  /** The middle of the cat, in device px. */
  readonly at: Spot;
  /** Where its bubble would hang if it had the room for itself; whole UI px. */
  readonly bubble: Spot;
};
/** NN-G4.3: a hired staff cat that is ready to be pepped, in the same space as a cat. */
type StaffSeat = {
  readonly staffId: number;
  readonly staffIndex: number;
  /** The middle of the staff cat, in device px. */
  readonly at: Spot;
};
/** One tap box that has to keep clear of every other actor, cat or staff. */
type Actor = {
  /** The middle of this actor, in device px. */
  readonly at: Spot;
  /** The middle of every other actor, cat or staff, in device px. */
  readonly others: readonly Spot[];
};

/** Focused, then holding a tip, then waiting for food, then everyone else seated. */
function rank(cat: CatVisit, focusedCatId: number | undefined): number {
  if (cat.id === focusedCatId) return 0;
  if (cat.pendingTip > 0) return 1;
  return cat.state === 'waiting' ? 2 : 3;
}

/** The first arrangement that exists, from the most comfortable demands to the least. */
function firstOf<T>(
  demands: readonly number[],
  arrangeFor: (demand: number) => T | null,
): T | null {
  for (const demand of demands) {
    const found = arrangeFor(demand);
    if (found) return found;
  }
  return null;
}

/**
 * Plan the tap targets for one frame: at most four cats and two ready staff, each inside
 * the stage and on its own actor, with 8 CSS px between them, and an order bubble for each
 * cat. `zones` is the whole answer: an actor that is not in it has no hit box and no bubble.
 *
 * A target covers the middle of its own cat and of no other cat or staff in the picture,
 * with or without a target. So a tap always reaches the actor under the finger. The bubble
 * hangs over the head of the cat, or right beside it where two cats sit one above the
 * other. Seats are added in order of priority, and everything makes room for each new one.
 * A seat only goes without when no arrangement has room for its target and its bubble next
 * to the more urgent ones. Ready staff are offered after the cats but share the same pass,
 * so they can never cover a cat's centre or sit closer than 8 CSS px to a cat box.
 */
export function planWorldTargets(opts: {
  readonly state: LiveState;
  readonly cam: WorldCamera;
  readonly vp: ViewportModel;
  readonly anchors: RoomAnchors;
  readonly focusedCatId?: number;
  /** NN-G4.3: ready-to-pep hired staff ids (persistent sim ids). */
  readonly readyStaffIds?: readonly number[];
}): { readonly zones: readonly WorldZone[] } {
  const { cam, vp, anchors, focusedCatId } = opts;
  const day = opts.state.day;
  if (!day) return { zones: [] };
  // All distances below are whole device px, and so is every place: the camera moves in them.
  const { stage, uiZoom } = vp;
  const target = catTarget(vp);
  const half = (target / 2) * uiZoom;
  const step = 2 * half + Math.ceil(GAP_CSS * vp.effDpr);
  // Edges of a hit box count as inside, and a tap can miss the middle of a cat by half a
  // CSS px. This much room keeps that tap on the right side of every edge.
  const edge = Math.ceil(vp.effDpr / 2);
  const [right, bottom] = [stage.x + stage.w, stage.y + stage.h];
  const stageUi: Rect = {
    x: stage.x / uiZoom,
    y: stage.y / uiZoom,
    w: stage.w / uiZoom,
    h: stage.h / uiZoom,
  };
  const head = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / uiZoom;
  /** Right at the rim counts: it can be tapped there, and no other target may cover it. */
  const onStage = (p: Spot): boolean =>
    p.x >= stage.x && p.x <= right && p.y >= stage.y && p.y <= bottom;

  const catById = new Map(day.cats.map((c) => [c.id, c]));
  const seated: Seated[] = [];
  day.seats.forEach((id, seat) => {
    const cat = id === null ? undefined : catById.get(id);
    // A cat still walking to its stool has no order yet and nothing to tap.
    if (!cat || cat.state === 'queued' || cat.state === 'walkingIn') return;
    const feet = anchors.seatFeet(seat);
    const ui = worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, vp);
    const at: Spot = { x: Math.round(ui.x * uiZoom), y: Math.round(ui.y * uiZoom) };
    if (!onStage(at)) return;
    seated.push({ seat, cat, at, bubble: bubbleAt({ x: ui.x, y: ui.y - head }, stageUi) });
  });
  // NN-G4.3: ready staff, by station position, on the stage only. The cap is applied to
  // the targets that actually *place*, never to the candidate list: a clipped or colliding
  // first hire must not hide a later hire that does fit.
  const staff: StaffSeat[] = [];
  for (const staffId of opts.readyStaffIds ?? []) {
    const idx = (day.stations ?? []).findIndex((s) => s.staffId === staffId);
    if (idx < 0) continue;
    const feet = anchors.staffAnchor(idx);
    const ui = worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, vp);
    const at: Spot = { x: Math.round(ui.x * uiZoom), y: Math.round(ui.y * uiZoom) };
    if (onStage(at)) staff.push({ staffId, staffIndex: idx, at });
  }
  const order = [...seated].sort((a, b) => {
    const byRank = rank(a.cat, focusedCatId) - rank(b.cat, focusedCatId);
    if (byRank !== 0) return byRank;
    const bothWait = rank(a.cat, focusedCatId) === 2;
    return (bothWait ? b.cat.waitTicks - a.cat.waitTicks : 0) || a.seat - b.seat;
  });

  const targetWays: readonly Way[] = [{ x: step }, { y: step }];
  const offCat: readonly Way[] = [{ x: half + edge }, { y: half + edge }];
  /** Every actor middle a target of `a` could cover, given how far it may move. */
  const around = (a: Actor): readonly Spot[] =>
    a.others.filter(
      (o) => Math.abs(o.x - a.at.x) < 2 * half + edge && Math.abs(o.y - a.at.y) < 2 * half + edge,
    );
  /** Hit boxes that reach at least `past` device px beyond the middle of their actors. */
  const placeTargets = (chosen: readonly Actor[], past: number): readonly Spot[] | null => {
    const reach = half - past;
    const boxes = chosen.map(({ at }): Box => ({
      at,
      min: { x: Math.max(stage.x + half, at.x - reach), y: Math.max(stage.y + half, at.y - reach) },
      max: { x: Math.min(right - half, at.x + reach), y: Math.min(bottom - half, at.y + reach) },
    }));
    const pairs = chosen.flatMap((c, box): Pair[] => [
      ...around(c).map((other) => ({ box, other, ways: offCat })),
      ...boxes.slice(0, box).map((_, other) => ({ box, other, ways: targetWays })),
    ]);
    return arrange(boxes, pairs);
  };
  const bubbleWays: readonly Way[] = [{ x: BUBBLE_W }, { y: BUBBLE_H + BUBBLE_TAIL_H }];
  /** Bubbles that reach at least `past` UI px beyond the middle of their cats. */
  const hangBubbles = (chosen: readonly Seated[], past: number): readonly Spot[] | null => {
    const boxes = chosen.map(({ at, bubble }): Box => {
      const [first, last] = bubbleOver(at.x / uiZoom, past, stageUi);
      return { at: bubble, min: { x: first, y: bubble.y }, max: { x: last, y: bubble.y } };
    });
    const pairs = boxes.flatMap((_, box): Pair[] =>
      boxes.slice(0, box).map((__, other) => ({ box, other, ways: bubbleWays })),
    );
    return arrange(boxes, pairs);
  };

  // Every cat middle and staff middle on the stage: no box may cover any of them.
  const catSpots = seated.map((c) => c.at);

  let chosen: readonly Seated[] = [];
  let targets: readonly Spot[] = [];
  let bubbles: readonly Spot[] = [];
  // The focused cat is offered first; then waiting cats in `order`, and one that has no
  // room is passed over for the next (a cat one seat away must not lose its order
  // because a cat across the room took a slot).
  const offers = [
    ...order.filter((c) => rank(c.cat, focusedCatId) === 0),
    ...order.filter((c) => rank(c.cat, focusedCatId) !== 0),
  ];
  for (const c of offers) {
    if (chosen.length >= MAX_WORLD_CAT_TARGETS) break;
    const next = [...chosen, c];
    const actors: Actor[] = next.map((s) => ({
      at: s.at,
      others: [...catSpots, ...staff.map((s2) => s2.at)].filter((o) => o !== s.at),
    }));
    const boxes = firstOf([edge, 0], (past) => placeTargets(actors, past));
    const over = boxes && firstOf(BUBBLE_PAST, (past) => hangBubbles(next, past));
    if (over) [chosen, targets, bubbles] = [next, boxes, over];
  }

  // NN-G4.3: ready staff share the exact same 2D separation pass, after the cats. A tight
  // room may skip a staff target: the counter's `counter.pep` button stays 1-tap clickable.
  // The arrange solve is re-run over the cats plus every placed staff plus the candidate,
  // so a new staff box can never land within 8 CSS px of a cat box (or another staff box)
  // and the cats keep their bubbles.
  const staffSpots = staff.map((s) => s.at);
  const zones: WorldZone[] = chosen.map(({ seat, cat, at }, i) => {
    const [box, bubble] = [targets[i]!, bubbles[i]!];
    return {
      seat,
      catId: cat.id,
      rect: {
        x: box.x / uiZoom - target / 2,
        y: box.y / uiZoom - target / 2,
        w: target,
        h: target,
      },
      bubble: { ...bubble, w: BUBBLE_W, h: BUBBLE_H },
      tail: tailAt(at.x / uiZoom, bubble.x),
    };
  });
  const placedStaff: StaffSeat[] = [];
  let catBoxes: readonly Spot[] = targets;
  let staffBoxes: readonly Spot[] = [];
  for (const s of staff) {
    if (placedStaff.length >= MAX_WORLD_STAFF_TARGETS) break;
    const nextStaff = [...placedStaff, s];
    const actors: Actor[] = [
      ...chosen.map((c) => ({
        at: c.at,
        others: [...catSpots, ...staffSpots].filter((o) => o !== c.at),
      })),
      ...nextStaff.map((st) => ({
        at: st.at,
        others: [...catSpots, ...staffSpots].filter((o) => o !== st.at),
      })),
    ];
    const boxes = firstOf([edge, 0], (past) => placeTargets(actors, past));
    if (!boxes) continue;
    catBoxes = boxes.slice(0, chosen.length);
    staffBoxes = boxes.slice(chosen.length);
    placedStaff.push(s);
  }
  // Re-anchor the cat zones on the final (staff-aware) arrangement, then append the
  // staff zones from the same solve so earlier staff stay 8 CSS px clear of later ones.
  for (let i = 0; i < chosen.length; i++) {
    const box = catBoxes[i]!;
    const z = zones[i]!;
    zones[i] = {
      ...z,
      rect: {
        x: box.x / uiZoom - target / 2,
        y: box.y / uiZoom - target / 2,
        w: target,
        h: target,
      },
    };
  }
  placedStaff.forEach((s, i) => {
    const box = staffBoxes[i]!;
    zones.push({
      seat: s.staffIndex,
      catId: -1,
      staffId: s.staffId,
      staffIndex: s.staffIndex,
      rect: {
        x: box.x / uiZoom - target / 2,
        y: box.y / uiZoom - target / 2,
        w: target,
        h: target,
      },
      bubble: { x: 0, y: 0, w: BUBBLE_W, h: BUBBLE_H },
      tail: Math.floor(BUBBLE_W / 2),
    });
  });
  return { zones };
}

/**
 * The camera for a crowd of four or more waiting cats on a phone, checked against the
 * planner: the fit zoom is kept when the planner holds every waiting cat there (a room
 * that already fits the stage shows the most cats at once; zooming in narrows the
 * picture), otherwise the first wider zoom (pitch, cover) that holds them all, otherwise
 * the fit zoom again with the camera panning to the focused cat (a 320 px phone whose
 * row no zoom can show at once).
 */
export function crowdPlanCamera(opts: {
  readonly state: LiveState;
  readonly vp: ViewportModel;
  readonly anchors: RoomAnchors;
  readonly room: RoomBounds;
  readonly base: number;
  readonly focusedCatId?: number;
  readonly waiting: readonly FollowTarget[];
  readonly focus: FollowTarget | null;
  readonly seats: readonly number[];
}): { readonly zoom: number; readonly follow: FollowTarget | undefined } {
  const { state, vp, anchors, room, base, focusedCatId } = opts;
  const held = (zoom: number): boolean => {
    const at = crowdCameraAt({ ...opts, zoom });
    const cam = cameraScroll(
      vp.stage,
      room,
      vp.effDpr,
      at.follow,
      false,
      zoom > base ? zoom : undefined,
    );
    const zones = planWorldTargets({ state, cam, vp, anchors, focusedCatId }).zones;
    return opts.seats.every((seat) => zones.some((z) => z.seat === seat));
  };
  const { frame } = crowdFrame({ ...opts, holds: held });
  return { zoom: frame.zoom, follow: frame.follow };
}
