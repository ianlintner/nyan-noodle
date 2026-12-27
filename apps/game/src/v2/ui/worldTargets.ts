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
/** At most four world-space cat targets, even in the 18-seat Grand Hall. */
export const MAX_WORLD_CAT_TARGETS = 4;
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
  /** The hit box, over the middle of the cat. */
  readonly rect: Rect;
  /** What `OrderBubble.sync` hangs the bubble from, so that it clears the head. */
  readonly bubbleFrom: Point;
};
type Candidate = { readonly seat: number; readonly cat: CatVisit; readonly at: Point };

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
 * target slides just far enough to clear it; if that is too far, its whole row
 * makes room. A target never slides off its own cat or onto the middle of another
 * one, so a tap always reaches the cat under the finger; if no such spot exists
 * the seat goes without a target this frame.
 */
export function planWorldTargets(opts: {
  readonly state: LiveState;
  readonly cam: WorldCamera;
  readonly vp: ViewportModel;
  readonly anchors: RoomAnchors;
  readonly focusedCatId?: number;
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
  const order = [...seated].sort((a, b) => {
    const byRank = rank(a.cat, focusedCatId) - rank(b.cat, focusedCatId);
    if (byRank !== 0) return byRank;
    const bothWait = rank(a.cat, focusedCatId) === 2;
    return (bothWait ? b.cat.waitTicks - a.cat.waitTicks : 0) || a.seat - b.seat;
  });

  const gap = Math.ceil((8 * vp.effDpr) / vp.uiZoom);
  // A bubble hangs just above a 30 px box. Zoomed in, the cat is taller than that
  // box, so the bubble moves up by the rest of the cat and leaves its face free.
  const head = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / vp.uiZoom;
  const raise = Math.max(0, head - HALF - BUBBLE_ZONE_GAP / 2);
  type Planned = WorldZone & { readonly own: Candidate; readonly at: Point; readonly bubble: Rect };
  const place = (own: Candidate, at: Point, bubbleX = at.x): Planned => {
    const bubbleFrom = { x: bubbleX, y: at.y - raise };
    return {
      own,
      at,
      seat: own.seat,
      catId: own.cat.id,
      rect: { x: at.x - HALF, y: at.y - HALF, w: CAT_TARGET, h: CAT_TARGET },
      bubbleFrom,
      bubble: { ...bubbleAt(bubbleFrom, stage), w: BUBBLE_W, h: BUBBLE_H },
    };
  };
  const near = (a: Point, b: Point, by: number): boolean =>
    Math.abs(a.x - b.x) < by && Math.abs(a.y - b.y) < by;
  const fits = (z: Planned, others: readonly Planned[]): boolean =>
    onStage(z.at) &&
    near(z.at, z.own.at, HALF + 0.01) &&
    seated.every((o) => o === z.own || !near(z.at, o.at, HALF)) &&
    others.every((o) => apart(o.rect, z.rect, gap) && apart(o.bubble, z.bubble, 0));

  /** Slide only `c`, by as little as possible. */
  const slide = (c: Candidate, zones: readonly Planned[]): Planned[] | null => {
    // One bubble width apart also clears the bubbles of two cats in the same row.
    const step = Math.max(CAT_TARGET + gap, BUBBLE_W);
    const far = (p: Point): number => Math.abs(p.x - c.at.x) + Math.abs(p.y - c.at.y);
    const spots = zones.flatMap(({ at }): Point[] => [
      { x: at.x + step, y: c.at.y },
      { x: at.x - step, y: c.at.y },
      { x: c.at.x, y: at.y + step },
      { x: c.at.x, y: at.y - step },
    ]);
    const found = [c.at, ...spots.sort((a, b) => far(a) - far(b))]
      .map((p) => place(c, p))
      .find((z) => fits(z, zones));
    return found ? [...zones, found] : null;
  };
  /** Left-to-right centres `step` apart and on stage, none further off than it must
   * be. They are whole UI px, so neighbours never overlap by a rounding error. */
  const pack = (xs: readonly number[], half: number, step: number): number[] => {
    // Without the steps between them the centres only have to stay in order.
    const wish = xs.map((x, i) => x - i * step);
    const first = Math.ceil(stage.x + half);
    const last = Math.floor(stage.x + stage.w - half) - (xs.length - 1) * step;
    return wish.map((_, i) => {
      const middle = (Math.max(...wish.slice(0, i + 1)) + Math.min(...wish.slice(i))) / 2;
      return Math.max(first, Math.min(last, Math.round(middle))) + i * step;
    });
  };
  /** Move the whole row of `c` a little, so that everybody in it has room. */
  const spread = (c: Candidate, zones: readonly Planned[]): Planned[] | null => {
    const sameRow = (z: Planned): boolean => Math.abs(z.own.at.y - c.at.y) < 1;
    const row = [...zones.filter(sameRow).map((z) => z.own), c].sort((a, b) => a.at.x - b.at.x);
    const xs = row.map((o) => o.at.x);
    const targets = pack(xs, HALF, CAT_TARGET + gap);
    const bubbles = pack(xs, BUBBLE_W / 2, BUBBLE_W);
    const result = zones.filter((z) => !sameRow(z));
    for (const [i, own] of row.entries()) {
      const z = place(own, { x: targets[i]!, y: own.at.y }, bubbles[i]);
      if (!fits(z, result)) return null;
      result.push(z);
    }
    return result;
  };

  let zones: Planned[] = [];
  for (const c of order) {
    if (zones.length >= MAX_WORLD_CAT_TARGETS) break;
    zones = slide(c, zones) ?? spread(c, zones) ?? zones;
  }
  return { zones: zones.sort((a, b) => order.indexOf(a.own) - order.indexOf(b.own)) };
}
