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

/**
 * Which four waiting stools the crowd camera frames. When the player has
 * focused one of them, the window must include that stool — otherwise the
 * focused cat can end up outside the view even though four others are shown.
 */
export function crowdSeatWindow(seats: readonly number[], focusSeat: number | null): number[] {
  const sorted = [...seats].sort((a, b) => a - b);
  if (sorted.length <= 4) return sorted;
  if (focusSeat === null) return sorted.slice(0, 4);
  const index = sorted.indexOf(focusSeat);
  if (index < 0) return sorted.slice(0, 4);
  const start = Math.min(Math.max(0, index - 1), sorted.length - 4);
  return sorted.slice(start, start + 4);
}

/**
 * Four stools are 64 texels apart. Each cat needs a 44 CSS px tap target with
 * 8 CSS px clear of the next one; at fit zoom on a phone the boxes collide.
 * Widen the view by whole zoom steps until a whole row of four fits.
 */
export function crowdZoom(
  base: number,
  effDpr: number,
  waiting: number,
  seatGapTexels = 64,
): number {
  if (waiting < 4) return base;
  const targetDev = 44 * effDpr;
  const needed = Math.ceil((targetDev + 8 * effDpr) / seatGapTexels);
  return Math.max(base, needed);
}

/**
 * Follow point for a crowd: keep every framed cat inside the clipped stage,
 * with priority for the focused cat when a row break makes that impossible.
 * Works in the camera's texel space, so it composes with `cameraScroll`.
 */
export function crowdFocusTarget(
  stage: Rect,
  room: RoomBounds,
  zoom: number,
  points: readonly FollowTarget[],
  focus?: FollowTarget | null,
  effDpr = 1,
): FollowTarget {
  const viewW = stage.w / zoom;
  const viewH = stage.h / zoom;
  const margin = (22 * effDpr + 2 * effDpr) / zoom;
  const clamp = (value: number, span: number, view: number): number =>
    Math.min(Math.max(0, Math.floor(Math.max(0, span - view) * zoom) / zoom), value);
  const axis = (which: 'x' | 'y'): number => {
    const values = points.length ? points : focus ? [focus] : [];
    if (!values.length) return (which === 'x' ? room.w : room.h) / 2;
    const view = which === 'x' ? viewW : viewH;
    const interval = (p: FollowTarget): [number, number] => [
      p[which] - view + margin,
      p[which] - margin,
    ];
    const [lo, hi] = values
      .map(interval)
      .reduce<[number, number]>(
        (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])],
        [-Infinity, Infinity],
      );
    const chosen =
      lo <= hi
        ? (lo + hi) / 2
        : focus
          ? (() => {
              const [flo, fhi] = interval(focus);
              return (flo + fhi) / 2;
            })()
          : values[0]![which];
    return clamp(chosen, which === 'x' ? room.w : room.h, view);
  };
  return { x: axis('x') + viewW / 2, y: axis('y') + viewH / 2 };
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
  const Z = zoomOverride ?? cameraZoom(stage, room, effDpr);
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
