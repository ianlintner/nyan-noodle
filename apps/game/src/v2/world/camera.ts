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

const clamp = (value: number, max: number): number =>
  Math.min(Math.max(0, value), Math.max(0, max));

/**
 * Scroll in texels. At fit zoom the room is centred in the stage; at larger
 * zoom the follow target is centred and clamped to the room. Scroll is snapped
 * so scroll * zoom is an exact integer (device-pixel aligned rendering).
 */
export function cameraScroll(
  stage: Rect,
  room: RoomBounds,
  effDpr: number,
  followTarget?: FollowTarget,
): WorldCamera {
  const Z = cameraZoom(stage, room, effDpr);
  const fit = Math.min(Math.floor(stage.w / room.w), Math.floor(stage.h / room.h));
  let sx: number;
  let sy: number;
  if (Z <= fit) {
    sx = (room.w - stage.w / Z) / 2;
    sy = (room.h - stage.h / Z) / 2;
  } else {
    const target = followTarget ?? { x: room.w / 2, y: room.h / 2 };
    sx = clamp(target.x - stage.w / (2 * Z), room.w - stage.w / Z);
    sy = clamp(target.y - stage.h / (2 * Z), room.h - stage.h / Z);
  }
  return {
    zoom: Z,
    scrollX: Math.round(sx * Z) / Z,
    scrollY: Math.round(sy * Z) / Z,
  };
}

/** Apply the computed camera to a Phaser 4 main camera, clipped to the stage. */
export function applyWorldCamera(
  cam: Phaser.Cameras.Scene2D.Camera,
  stage: Rect,
  room: RoomBounds,
  effDpr: number,
  followTarget?: FollowTarget,
): WorldCamera {
  const model = cameraScroll(stage, room, effDpr, followTarget);
  cam
    .setViewport(stage.x, stage.y, stage.w, stage.h)
    .setOrigin(0, 0)
    .setZoom(model.zoom)
    .setScroll(model.scrollX, model.scrollY);
  return model;
}
