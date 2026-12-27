/** World-space -> stage-UI targeting helpers shared by UiScene and target tests.
 * Extracted from UiScene.ts to keep both files under the 400 LOC cap. */
import type { Rect, ViewportModel } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';
import { CAT_MIDDLE, CAT_TOP, type RoomAnchors } from '../world/roomAnchors';
import { arrange, type Box, type Pair, type Spot, type Way } from './arrange';
import { BUBBLE_H, BUBBLE_TAIL_H, BUBBLE_W, bubbleAt, tailAt } from './kit/bubble';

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
/** Free space between two targets, in CSS px. */
const GAP_CSS = 8;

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
  /** The hit box, over the middle of the cat. */
  readonly rect: Rect;
  /** The body of the order bubble, over the head of the cat; whole UI px. */
  readonly bubble: Rect;
  /** Where the pointer of the bubble ends, from the left edge of its body. */
  readonly tail: number;
};
type Candidate = {
  readonly seat: number;
  readonly cat: CatVisit;
  readonly box: Box;
  readonly bubbleY: number;
};

/** Focused, then holding a tip, then waiting for food, then everyone else seated. */
function rank(cat: CatVisit, focusedCatId: number | undefined): number {
  if (cat.id === focusedCatId) return 0;
  if (cat.pendingTip > 0) return 1;
  return cat.state === 'waiting' ? 2 : 3;
}

/**
 * Plan the tap targets for one frame: at most four, each inside the stage and on its own
 * cat, with 8 CSS px between them, and an order bubble for each. `zones` is the whole
 * answer: a seat that is not in it has no hit box and no bubble.
 *
 * A target covers the middle of its own cat and of no other one, so a tap always reaches
 * the cat under the finger. The bubble is narrower than the target and moves sideways
 * with it. Seats are added in order of priority, and all targets make room for each new
 * one. A seat only goes without when no arrangement has room for it next to the more
 * urgent ones.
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
  // All distances below are whole device px.
  const { stage, uiZoom } = vp;
  const half = (CAT_TARGET / 2) * uiZoom;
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

  const catById = new Map(day.cats.map((c) => [c.id, c]));
  const seated: Candidate[] = [];
  day.seats.forEach((id, seat) => {
    const cat = id === null ? undefined : catById.get(id);
    // A cat still walking to its stool has no order yet and nothing to tap.
    if (!cat || cat.state === 'queued' || cat.state === 'walkingIn') return;
    const feet = anchors.seatFeet(seat);
    const ui = worldToStageUi({ x: feet.x, y: feet.y - CAT_MIDDLE }, cam, vp);
    const at: Spot = { x: Math.round(ui.x * uiZoom), y: Math.round(ui.y * uiZoom) };
    const inView =
      at.x >= stage.x + edge &&
      at.x <= right - edge &&
      at.y >= stage.y + edge &&
      at.y <= bottom - edge;
    if (!inView) return;
    const reach = half - edge;
    const box: Box = {
      at,
      min: { x: Math.max(stage.x + half, at.x - reach), y: Math.max(stage.y + half, at.y - reach) },
      max: { x: Math.min(right - half, at.x + reach), y: Math.min(bottom - half, at.y + reach) },
    };
    seated.push({ seat, cat, box, bubbleY: bubbleAt({ x: ui.x, y: ui.y - head }, stageUi).y });
  });
  const order = [...seated].sort((a, b) => {
    const byRank = rank(a.cat, focusedCatId) - rank(b.cat, focusedCatId);
    if (byRank !== 0) return byRank;
    const bothWait = rank(a.cat, focusedCatId) === 2;
    return (bothWait ? b.cat.waitTicks - a.cat.waitTicks : 0) || a.seat - b.seat;
  });

  /** Two targets are apart sideways, or in height with neither bubble over the other. */
  const waysFor = (a: Candidate, b: Candidate): readonly Way[] => {
    const level = Math.abs(a.bubbleY - b.bubbleY) < BUBBLE_H + BUBBLE_TAIL_H;
    return [{ x: step }, level ? { x: BUBBLE_W * uiZoom, y: step } : { y: step }];
  };
  const offCat: readonly Way[] = [{ x: half + edge }, { y: half + edge }];
  /** The cats that a target of `c` could cover, given how far it may move. */
  const around = (c: Candidate): readonly Candidate[] =>
    seated.filter(
      ({ box: { at } }) =>
        at !== c.box.at &&
        Math.abs(at.x - c.box.at.x) < 2 * half &&
        Math.abs(at.y - c.box.at.y) < 2 * half,
    );
  const placeAll = (chosen: readonly Candidate[]): readonly Spot[] | null => {
    const pairs = chosen.flatMap((c, box): Pair[] => [
      ...around(c).map((o) => ({ box, other: o.box.at, ways: offCat })),
      ...chosen.slice(0, box).map((o, other) => ({ box, other, ways: waysFor(c, o) })),
    ]);
    return arrange(
      chosen.map((c) => c.box),
      pairs,
    );
  };

  let chosen: readonly Candidate[] = [];
  let spots: readonly Spot[] = [];
  for (const c of order) {
    if (chosen.length >= MAX_WORLD_CAT_TARGETS) break;
    const next = placeAll([...chosen, c]);
    if (next) [chosen, spots] = [[...chosen, c], next];
  }
  return {
    zones: chosen.map(({ seat, cat, box, bubbleY }, i) => {
      const middle = { x: spots[i]!.x / uiZoom, y: spots[i]!.y / uiZoom };
      const bubbleX = bubbleAt(middle, stageUi).x;
      return {
        seat,
        catId: cat.id,
        rect: {
          x: middle.x - CAT_TARGET / 2,
          y: middle.y - CAT_TARGET / 2,
          w: CAT_TARGET,
          h: CAT_TARGET,
        },
        bubble: { x: bubbleX, y: bubbleY, w: BUBBLE_W, h: BUBBLE_H },
        tail: tailAt(box.at.x / uiZoom, bubbleX),
      };
    }),
  };
}
