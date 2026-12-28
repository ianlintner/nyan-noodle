/** World-space -> stage-UI targeting helpers shared by UiScene and target tests.
 * Extracted from UiScene.ts to keep both files under the 400 LOC cap. */
import type { Rect, ViewportModel } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';
import { CAT_MIDDLE, CAT_TOP, type RoomAnchors } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_W, BUBBLE_ZONE_GAP, bubbleAt } from './kit/bubble';

export type LiveState = ReturnType<LiveBridge['getState']>;
type CatVisit = NonNullable<LiveState['day']>['cats'][number];

export type WorldCamera = {
  readonly zoom: number;
  readonly scrollX: number;
  readonly scrollY: number;
};
/** At most four cat and two staff world targets, even in the 18-seat Grand Hall. */
export const MAX_WORLD_CAT_TARGETS = 4;
export const MAX_WORLD_STAFF_TARGETS = 2;
/** Every cat target is one 30x30 UI px square. */
export const CAT_TARGET = 30;
const HALF = CAT_TARGET / 2;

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

type Point = { readonly x: number; readonly y: number };
export type WorldZone = {
  readonly seat: number;
  readonly catId: number;
  /** NN-G4.3: set for a ready staff target, in place of a customer cat. */
  readonly staffId?: number;
  /** Station position (0-based), used only to find the world anchor. */
  readonly staffIndex?: number;
  /** The hit box, over the middle of the cat. */
  readonly rect: Rect;
  /** What `OrderBubble.sync` hangs the bubble from, so that it clears the head. */
  readonly bubbleFrom: Point;
};
type Candidate = {
  readonly seat: number;
  readonly cat: CatVisit | null;
  readonly staffId?: number;
  readonly staffIndex?: number;
  readonly at: Point;
};

/** Focused, then holding a tip, then waiting for food, then everyone else seated. */
function rank(cat: CatVisit, focusedCatId: number | undefined): number {
  if (cat.id === focusedCatId) return 0;
  if (cat.pendingTip > 0) return 1;
  return cat.state === 'waiting' ? 2 : 3;
}

const apart = (a: Rect, b: Rect, gap: number): boolean =>
  b.x - (a.x + a.w) >= gap ||
  a.x - (b.x + b.w) >= gap ||
  b.y - (a.y + a.h) >= gap ||
  a.y - (b.y + b.h) >= gap;

/**
 * Plan the tap targets for one frame: at most four, each inside the stage, with
 * 8 CSS px between hit boxes and no bubble over another bubble. `zones` is the
 * whole answer: a seat that is not in it has no hit box and no bubble.
 *
 * Seats are handled in priority order. One that lands too close to an earlier
 * target slides just far enough to clear it. It never slides off its own cat or
 * onto the middle of another one, so a tap always reaches the cat under the
 * finger; if no such spot exists the seat goes without a target this frame.
 */
export function planWorldTargets(opts: {
  readonly state: LiveState;
  readonly cam: WorldCamera;
  readonly vp: ViewportModel;
  readonly anchors: RoomAnchors;
  readonly focusedCatId?: number;
  /** Ready-to-pep hired staff ids, at most MAX_WORLD_STAFF_TARGETS are used. */
  readonly readyStaffIds?: readonly number[];
}): { readonly zones: readonly WorldZone[] } {
  const { cam, vp, anchors, focusedCatId } = opts;
  const day = opts.state.day;
  if (!day) return { zones: [] };
  const stage: Rect = {
    x: vp.stage.x / vp.uiZoom,
    y: vp.stage.y / vp.uiZoom,
    w: vp.stage.w / vp.uiZoom,
    h: vp.stage.h / vp.uiZoom,
  };
  const onStage = (p: Point): boolean =>
    p.x >= stage.x + HALF &&
    p.x <= stage.x + stage.w - HALF &&
    p.y >= stage.y + HALF &&
    p.y <= stage.y + stage.h - HALF;

  const catById = new Map(day.cats.map((c) => [c.id, c]));
  const seated: Candidate[] = [];
  day.seats.forEach((id, seat) => {
    const cat = id === null ? undefined : catById.get(id);
    // A cat still walking to its stool has no order yet and nothing to tap.
    if (!cat || cat.state === 'queued' || cat.state === 'walkingIn') return;
    const feet = anchors.seatFeet(seat);
    const at = worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, vp);
    if (onStage(at)) seated.push({ seat, cat, at });
  });
  const staff: Candidate[] = [];
  for (const staffId of opts.readyStaffIds ?? []) {
    const idx = (day.stations ?? []).findIndex((s) => s.staffId === staffId);
    if (idx < 0) continue;
    const feet = anchors.staffAnchor(idx);
    const at = worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, vp);
    if (onStage(at)) staff.push({ seat: idx, cat: null, staffId, staffIndex: idx, at });
  }
  const order = [...seated].sort((a, b) => {
    const byRank = rank(a.cat!, focusedCatId) - rank(b.cat!, focusedCatId);
    if (byRank !== 0) return byRank;
    const bothWait = rank(a.cat!, focusedCatId) === 2;
    return (bothWait ? b.cat!.waitTicks - a.cat!.waitTicks : 0) || a.seat - b.seat;
  });

  const gap = Math.ceil((8 * vp.effDpr) / vp.uiZoom);
  // A bubble hangs just above a 30 px box. Zoomed in, the cat is taller than that
  // box, so the bubble moves up by the rest of the cat and leaves its face free.
  const head = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / vp.uiZoom;
  const raise = Math.max(0, head - HALF - BUBBLE_ZONE_GAP / 2);
  const zones: (WorldZone & { readonly bubble: Rect })[] = [];
  const boxes = (p: Point): Pick<WorldZone, 'rect' | 'bubbleFrom'> & { readonly bubble: Rect } => {
    const bubbleFrom = { x: p.x, y: p.y - raise };
    return {
      rect: { x: p.x - HALF, y: p.y - HALF, w: CAT_TARGET, h: CAT_TARGET },
      bubbleFrom,
      bubble: { ...bubbleAt(bubbleFrom, stage), w: BUBBLE_W, h: BUBBLE_H },
    };
  };
  const fits = (p: Point, own: Candidate): boolean => {
    if (!onStage(p)) return false;
    const { rect, bubble } = boxes(p);
    if (!zones.every((z) => apart(z.rect, rect, gap) && apart(z.bubble, bubble, 0))) return false;
    // Never hover a tap box over the middle of another occupied stool or a
    // ready staff cat, regardless of which actor type owns the box.
    const others = [...seated, ...staff];
    return others.every(
      (o) => o === own || Math.abs(o.at.x - p.x) >= HALF || Math.abs(o.at.y - p.y) >= HALF,
    );
  };
  // One bubble width apart also clears the bubbles of two cats in the same row.
  const step = Math.max(CAT_TARGET + gap, BUBBLE_W);
  const place = (c: Candidate, limit: number): void => {
    if (zones.length >= limit) return;
    const slides = zones
      .flatMap(({ rect }): Point[] => {
        const mid = { x: rect.x + HALF, y: rect.y + HALF };
        return [
          { x: mid.x + step, y: c.at.y },
          { x: mid.x - step, y: c.at.y },
          { x: c.at.x, y: mid.y + step },
          { x: c.at.x, y: mid.y - step },
        ];
      })
      .map((p) => ({ p, far: Math.abs(p.x - c.at.x) + Math.abs(p.y - c.at.y) }))
      .filter(({ far }) => far <= HALF)
      .sort((a, b) => a.far - b.far)
      .map(({ p }) => p);
    const at = [c.at, ...slides].find((p) => fits(p, c));
    if (at)
      zones.push({
        seat: c.seat,
        catId: c.cat?.id ?? -1,
        ...(c.staffId !== undefined ? { staffId: c.staffId, staffIndex: c.staffIndex } : {}),
        ...boxes(at),
      });
  };
  for (const c of order) {
    if (zones.length >= MAX_WORLD_CAT_TARGETS) break;
    place(c, MAX_WORLD_CAT_TARGETS);
  }
  // Staff share the same greedy 2D separation pass. A tight room may skip one:
  // counter.pep stays clickable as the always-available fallback.
  let staffPlaced = 0;
  for (const s of staff) {
    if (staffPlaced >= MAX_WORLD_STAFF_TARGETS) break;
    const before = zones.length;
    place(s, zones.length + 1);
    if (zones.length > before) staffPlaced += 1;
  }
  return { zones };
}
