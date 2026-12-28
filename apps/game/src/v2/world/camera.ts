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
/** Two stools are 64 world texels apart. */
const SEAT_PITCH_TEXELS = 64;

/**
 * The zoom a phone needs for a row of four waiting cats to keep a tap box each. Boxes
 * must sit `boxUi + gap` apart, in UI px: the box side the tap layer uses (`boxUi`,
 * 30 UI px on desktop, more on a low-quality phone) and 8 CSS px of clear space. The
 * four boxes collide at the fit zoom of most phones, so one cat of the four goes
 * without a target. A phone with room keeps its fit zoom; never a fractional zoom.
 */
export function crowdZoom(boxUi: number, effDpr: number, uiZoom: number, base: number): number {
  const step = boxUi * uiZoom + Math.ceil(TAP_GAP_CSS * effDpr);
  void uiZoom;
  return Math.max(base, Math.ceil(step / SEAT_PITCH_TEXELS));
}

/**
 * The scroll the camera rests at for a crowd: the middle of the waiting cats that
 * the stage can show at `zoom` (in bounds of `room`), so the group is centred and no
 * cat of it is left out. Returns null when there is nothing to frame.
 */
export function crowdTarget(
  stage: Rect,
  room: RoomBounds,
  zoom: number,
  waiting: readonly FollowTarget[],
  focus: FollowTarget | null,
): FollowTarget | null {
  if (waiting.length === 0) return null;
  const spanX = stage.w / zoom;
  const spanY = stage.h / zoom;
  const centre = (axis: 'x' | 'y'): number => {
    const total = axis === 'x' ? room.w : room.h;
    const span = axis === 'x' ? spanX : spanY;
    const sorted = [...waiting].sort((a, b) => a[axis] - b[axis]);
    // The longest run of waiting cats that fits the picture at once; ties go to the run
    // that holds the focused cat, then to the first (leftmost/topmost) one.
    let best = sorted.slice(0, 1);
    for (let i = 0; i < sorted.length; i++) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1]![axis] - sorted[i]![axis] <= span) j++;
      const run = sorted.slice(i, j + 1);
      const hasFocus = !!focus && run.some((p) => p[axis] === focus[axis]);
      const bestHasFocus = !!focus && best.some((p) => p[axis] === focus[axis]);
      if (run.length > best.length || (run.length === best.length && hasFocus && !bestHasFocus))
        best = run;
    }
    const mid = (best[0]![axis] + best[best.length - 1]![axis]) / 2;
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
