/** World-space -> stage-UI targeting helpers shared by UiScene and target tests.
 * Extracted from UiScene.ts to keep both files under the 400 LOC cap. */
import type { Rect, ViewportModel } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';
import { CAT_MIDDLE, CAT_TOP, type RoomAnchors } from '../world/roomAnchors';
import { BUBBLE_H, BUBBLE_TAIL_H, BUBBLE_W, BUBBLE_ZONE_GAP, bubbleAt } from './kit/bubble';

export type LiveState = ReturnType<LiveBridge['getState']>;
type CatVisit = NonNullable<LiveState['day']>['cats'][number];

export type WorldCamera = {
  readonly zoom: number;
  readonly scrollX: number;
  readonly scrollY: number;
};
/** At most four world-space cat targets, even in the 18-seat Grand Hall. */
export const MAX_WORLD_CAT_TARGETS = 4;
/** Every cat target is one square, at least 30x30 UI px. */
export const CAT_TARGET = 30;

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
  /** The real centre of the cat, for the bubble's pointer when the box slides. */
  readonly pointerAt: Point;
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
 * target slides just far enough to clear it. It never slides off its own cat or
 * onto the middle of another one, so a tap always reaches the cat under the
 * finger; if no such spot exists the seat goes without a target this frame.
 */
/**
 * Phone tap targets must be at least 44 CSS px. The UI layer draws in UI px,
 * so the required size shrinks as the UI zoom grows (and grows on low quality,
 * where the effective DPR is halved). The 30 px desktop minimum is unchanged.
 */
export function catTarget(vp: ViewportModel): number {
  return vp.size === 'phone' ? Math.ceil((44 * vp.effDpr) / vp.uiZoom) : CAT_TARGET;
}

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
  const target = catTarget(vp);
  const half = target / 2;
  const stage: Rect = {
    x: vp.stage.x / vp.uiZoom,
    y: vp.stage.y / vp.uiZoom,
    w: vp.stage.w / vp.uiZoom,
    h: vp.stage.h / vp.uiZoom,
  };
  const onStage = (p: Point): boolean =>
    p.x >= stage.x + half &&
    p.x <= stage.x + stage.w - half &&
    p.y >= stage.y + half &&
    p.y <= stage.y + stage.h - half;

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
  // A bubble hangs just above a target box. Zoomed in, the cat is taller than
  // that box, so the bubble moves up by the rest of the cat and leaves its face
  // free. The pointer still aims at the cat's own centre, not the box centre.
  const head = ((CAT_TOP - CAT_MIDDLE) * cam.zoom) / vp.uiZoom;
  // +1 keeps the integer body bottom at or above the cat head on fractional DPR.
  const raise = Math.max(0, Math.ceil(head) - BUBBLE_ZONE_GAP - BUBBLE_TAIL_H);
  const zones: (WorldZone & { readonly bubble: Rect })[] = [];
  const boxes = (
    at: Point,
    pointerAt: Point,
  ): Pick<WorldZone, 'rect' | 'bubbleFrom' | 'pointerAt'> & { readonly bubble: Rect } => ({
    rect: { x: at.x - half, y: at.y - half, w: target, h: target },
    // The bubble is centred on the cat, even when its hit box had to slide.
    bubbleFrom: { x: pointerAt.x, y: at.y - raise },
    pointerAt,
    bubble: { ...bubbleAt({ x: pointerAt.x, y: at.y - raise }, stage), w: BUBBLE_W, h: BUBBLE_H },
  });
  const fits = (p: Point, own: Candidate): boolean => {
    if (!onStage(p)) return false;
    const { rect, bubble } = boxes(p, own.at);
    if (!zones.every((z) => apart(z.rect, rect, gap) && apart(z.bubble, bubble, 0))) return false;
    return seated.every(
      (o) => o === own || Math.abs(o.at.x - p.x) >= half || Math.abs(o.at.y - p.y) >= half,
    );
  };
  // A bubble width apart also clears the bubbles of two cats in the same row.
  const step = Math.max(target + gap, BUBBLE_W);
  for (const c of order) {
    if (zones.length >= MAX_WORLD_CAT_TARGETS) break;
    const slides = zones
      .flatMap(({ rect }): Point[] => {
        const mid = { x: rect.x + half, y: rect.y + half };
        return [
          { x: mid.x + step, y: c.at.y },
          { x: mid.x - step, y: c.at.y },
          { x: c.at.x, y: mid.y + step },
          { x: c.at.x, y: mid.y - step },
        ];
      })
      .map((p) => ({ p, far: Math.abs(p.x - c.at.x) + Math.abs(p.y - c.at.y) }))
      .filter(({ far }) => far <= half)
      .sort((a, b) => a.far - b.far)
      .map(({ p }) => p);
    const at = [c.at, ...slides].find((p) => fits(p, c));
    if (at) zones.push({ seat: c.seat, catId: c.cat.id, ...boxes(at, c.at) });
  }
  return { zones };
}
