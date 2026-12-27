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
): WorldCamera {
  const Z = cameraZoom(stage, room, effDpr);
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
): WorldCamera {
  const model = cameraScroll(stage, room, effDpr, followTarget, anchorBottom);
  cam
    .setViewport(stage.x, stage.y, stage.w, stage.h)
    .setOrigin(0, 0)
    .setZoom(model.zoom)
    .setScroll(model.scrollX, model.scrollY);
  return model;
}
