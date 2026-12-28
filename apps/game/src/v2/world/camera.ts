/**
 * Pure device-pixel camera maths for the v2 world scene. No Phaser import:
 * unit tests run in jsdom with plain rects and stub cameras.
 *
 * The world camera is clipped to vp.stage instead of covering the whole canvas.
 * This is required by the NN-G1.2 ticket body, which explicitly supersedes the
 * "one camera covers the whole canvas" note in
 * docs/stylebook/chapters/05-tech-architecture.md §2.3 (epic-over-table
 * precedence); the canvas itself stays full-bleed for UiScene and the backdrop.
 */
import type Phaser from 'phaser';
import type { Rect } from '../boot/viewport';

export type RoomBounds = { readonly w: number; readonly h: number };
export type FollowTarget = { readonly x: number; readonly y: number };
export type WorldCamera = {
  readonly zoom: number;
  readonly scrollX: number;
  readonly scrollY: number;
};

/** Whole-number device-pixel zoom that fits the room inside the stage. */
export function cameraZoom(stage: Rect, room: RoomBounds, effDpr: number): number {
  const fit = Math.min(Math.floor(stage.w / room.w), Math.floor(stage.h / room.h));
  const minZ = Math.ceil((20 * effDpr) / 32);
  return Math.max(1, fit, minZ);
}

/** Free space between two cat targets, in CSS px (see `worldTargets`). */
export const TAP_GAP_CSS = 8;
/** Two neighbouring stools are 64 world texels apart. */
const SEAT_PITCH_TEXELS = 64;

/**
 * The zoom that puts the picture back over the whole room: from here on a larger zoom
 * no longer shows more of the row, it only shows less of it.
 */
export function coverZoom(stage: Rect, room: RoomBounds): number {
  return Math.max(1, Math.ceil(stage.w / room.w), Math.ceil(stage.h / room.h));
}

/**
 * The zoom a phone needs for four waiting cats side by side to keep a tap box each. The
 * boxes are `step` device px apart at most: the side of one box (`boxUi` UI px, more on a
 * low-quality phone) plus 8 CSS px of clear space between boxes. Neighbouring stools are
 * one seat pitch apart, so the zoom must be at least `step` pitches per seat. The fit
 * zoom is kept whenever it already separates the boxes, and the zoom never passes the
 * cover zoom: a box grid only needs as many columns as the stage can ever show, and a
 * phone that shows all four cats at a zoom that works today never loses one.
 */
export function crowdZoom(
  boxUi: number,
  effDpr: number,
  uiZoom: number,
  base: number,
  stage: Rect,
  room: RoomBounds,
): number {
  const step = boxUi * uiZoom + Math.ceil(TAP_GAP_CSS * effDpr);
  // `step` is the least distance between two box middles. Neighbouring stools are one
  // pitch apart, and the planner lines its boxes up one pitch apart, so the zoom it needs
  // is the one whose picture is at least `step` wide: the box side, the gap and a pitch
  // wide (any more only shows less of the row, not more boxes).
  const wanted = Math.max(base, Math.ceil(step / SEAT_PITCH_TEXELS));
  return Math.min(wanted, Math.max(base, coverZoom(stage, room)));
}

/**
 * Scroll that frames a crowd in the picture the stage shows at `zoom` (in bounds of
 * `room`). Two things are settled apart: the focused cat, which must be in the picture
 * whenever the picture can hold it, and then the longest run of waiting cats that fits
 * beside it. The picture is centred on that run, or on the focused cat when it sits
 * outside the longest run (then the run next to it goes). Returns null when there is
 * nothing to frame.
 */
export function fitCrowd(
  stage: Rect,
  room: RoomBounds,
  zoom: number,
  waiting: readonly FollowTarget[],
  focus: FollowTarget | null,
): FollowTarget | null {
  if (waiting.length === 0 && !focus) return null;
  if (waiting.length === 0) return { x: (focus as FollowTarget).x, y: (focus as FollowTarget).y };
  const spanX = stage.w / zoom;
  const spanY = stage.h / zoom;
  const centre = (axis: 'x' | 'y'): number => {
    const total = axis === 'x' ? room.w : room.h;
    const span = axis === 'x' ? spanX : spanY;
    const sorted = [...waiting].sort((a, b) => a[axis] - b[axis]);
    // The longest run of waiting cats that fits the picture at once; ties go to the
    // first (leftmost/topmost) one.
    let best = sorted.slice(0, 1);
    for (let i = 0; i < sorted.length; i++) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1]![axis] - sorted[i]![axis] <= span) j++;
      const run = sorted.slice(i, j + 1);
      if (run.length > best.length) best = run;
    }
    const focusSits = !!focus && sorted.some((p) => p[axis] === focus[axis]);
    const inRun = !!focus && best.some((p) => p[axis] === focus[axis]);
    // The focused cat is a hard constraint: a longer run elsewhere never pushes it out
    // of the picture when the picture can hold it at all.
    let mid = (best[0]![axis] + best[best.length - 1]![axis]) / 2;
    if (focusSits && !inRun) mid = focus[axis];
    const half = span / 2;
    return Math.min(Math.max(mid, half), Math.max(half, total - half));
  };
  return { x: centre('x'), y: centre('y') };
}

/**
 * Scroll in texels. At fit zoom the room is centred in the stage; at larger
 * zoom the follow target is centred and clamped to the room. Scroll is snapped
 * so scroll * zoom is an exact integer (device-pixel aligned rendering).
 * On desktop stages with a lot of spare height, fit rooms are anchored to the
 * bottom edge: the alley backdrop still fills the top and the cart no longer
 * floats in the middle of a wide, empty street.
 */
export function cameraScroll(
  stage: Rect,
  room: RoomBounds,
  effDpr: number,
  followTarget?: FollowTarget,
  anchorBottom = false,
  zoomOverride?: number,
): WorldCamera {
  const Z = zoomOverride && zoomOverride > 0 ? zoomOverride : cameraZoom(stage, room, effDpr);
  const fit = Math.min(Math.floor(stage.w / room.w), Math.floor(stage.h / room.h));
  const snap = (value: number): number => Math.round(value * Z) / Z;
  const maxScroll = (span: number, view: number): number =>
    Math.floor(Math.max(0, span - view / Z) * Z) / Z;
  const maxX = maxScroll(room.w, stage.w);
  const maxY = maxScroll(room.h, stage.h);
  if (Z <= fit) {
    const spare = stage.h - room.h * Z;
    return {
      zoom: Z,
      scrollX: snap((room.w - stage.w / Z) / 2),
      scrollY: snap(
        anchorBottom && spare >= 64 * effDpr ? room.h - stage.h / Z : (room.h - stage.h / Z) / 2,
      ),
    };
  }
  const target = followTarget ?? { x: room.w / 2, y: room.h / 2 };
  // Snap on the device-pixel grid first, then clamp to that same grid:
  // clamping after the snap could show one device pixel past the room edge.
  return {
    zoom: Z,
    scrollX: Math.min(maxX, Math.max(0, snap(target.x - stage.w / (2 * Z)))),
    scrollY: Math.min(maxY, Math.max(0, snap(target.y - stage.h / (2 * Z)))),
  };
}

/** Apply the computed camera to a Phaser 4 main camera, clipped to the stage. */
export function applyWorldCamera(
  cam: Phaser.Cameras.Scene2D.Camera,
  stage: Rect,
  room: RoomBounds,
  effDpr: number,
  followTarget?: FollowTarget,
  anchorBottom = false,
  zoomOverride?: number,
): WorldCamera {
  const model = cameraScroll(stage, room, effDpr, followTarget, anchorBottom, zoomOverride);
  cam
    .setViewport(stage.x, stage.y, stage.w, stage.h)
    .setOrigin(0, 0)
    .setZoom(model.zoom)
    .setScroll(model.scrollX, model.scrollY);
  return model;
}
