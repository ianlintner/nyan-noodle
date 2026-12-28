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

/** The zoom that puts the picture back over the whole room: from here on a larger zoom
 * no longer shows more of the room, it only shows less of it. */
export function coverZoom(stage: Rect, room: RoomBounds): number {
  return Math.max(1, Math.ceil(stage.w / room.w), Math.ceil(stage.h / room.h));
}

/**
 * Whether the camera has to leave the fit framing at all: a widened zoom below the cover
 * zoom only pans the picture (the room already fits), so it is not worth the move.
 */
export function framesCrowd(zoom: number, base: number, stage: Rect, room: RoomBounds): boolean {
  return zoom > base && zoom >= coverZoom(stage, room);
}

/**
 * The pitch zoom: the zoom at which four boxes side by side are at least `step` device px
 * apart (`boxUi` UI px per box, more on a low-quality phone, plus 8 CSS px of clear space).
 * Neighbouring stools are one seat pitch apart, so the zoom must be at least `step`
 * pitches per seat. This is a candidate for `crowdPlanZoom` (worldTargets), which asks the
 * planner whether a zoom really holds every waiting cat.
 */
export function crowdZoom(boxUi: number, effDpr: number, uiZoom: number, base: number): number {
  // `step` is the least distance between two box middles, and neighbouring stools are one
  // pitch apart, so the zoom must be at least `step` device px per pitch.
  const step = boxUi * uiZoom + Math.ceil(TAP_GAP_CSS * effDpr);
  return Math.max(base, Math.ceil(step / SEAT_PITCH_TEXELS));
}

/**
 * The zoom to use for a crowd of waiting cats, out of `candidates` (ascending, all >=
 * base): the first one whose planned targets hold every waiting cat. `fits` asks the
 * planner (arranging boxes is the only way to know: a box may sit a little off its cat,
 * so a zoom a little under the plain pitch arithmetic can still place all of them).
 * Falls back to the last candidate when none does (a 320 px phone cannot show the row at
 * once; the camera then pans to the focused cat).
 */
export function crowdZoomFit(
  candidates: readonly number[],
  fits: (zoom: number) => boolean,
): number {
  for (const zoom of candidates) if (fits(zoom)) return zoom;
  return candidates[candidates.length - 1] ?? 1;
}

/** Whether the picture at `zoom` is narrower than the room, so the camera pans. */
export function crowdNeedsPan(stage: Rect, zoom: number, room: RoomBounds): boolean {
  return room.w * zoom > stage.w || room.h * zoom > stage.h;
}

/**
 * Scroll that frames a crowd in the picture the stage shows at `zoom` (in bounds of
 * `room`). The focused cat is a hard constraint, on both axes: the picture centres on it
 * whenever the stage can hold it, so it is in view even when the longest run of waiting
 * cats sits elsewhere. When the focused cat is already inside the longest run of waiting
 * cats that fits the picture, the picture centres on that run instead (ties go to the
 * first, leftmost/topmost one). Returns null when there is nothing to frame.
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
  const inView = (p: FollowTarget, mid: FollowTarget): boolean =>
    Math.abs(p.x - mid.x) <= spanX / 2 && Math.abs(p.y - mid.y) <= spanY / 2;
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
    const mid = (best[0]![axis] + best[best.length - 1]![axis]) / 2;
    const half = span / 2;
    return Math.min(Math.max(mid, half), Math.max(half, total - half));
  };
  const runCentre = { x: centre('x'), y: centre('y') };
  // The run is picked per axis, so the focused cat can sit inside the x-run but on
  // another row. It stays a hard constraint on both axes: a run only wins the picture
  // when the focused cat is already in view with it.
  const keepsFocus = !!focus && inView(focus, runCentre);
  if (focus && !keepsFocus) {
    const clamp = (axis: 'x' | 'y', v: number): number => {
      const total = axis === 'x' ? room.w : room.h;
      const half = (axis === 'x' ? spanX : spanY) / 2;
      return Math.min(Math.max(v, half), Math.max(half, total - half));
    };
    return { x: clamp('x', focus.x), y: clamp('y', focus.y) };
  }
  return runCentre;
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
