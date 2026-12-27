import type Phaser from 'phaser';
import { NATIVE_WIDTH, TILE_SIZE } from '../config';

/** Map a native HUD point to page coordinates for touch/e2e targeting. */
export function nativeScreenPoint(
  scene: Phaser.Scene,
  x: number,
  y: number,
): { x: number; y: number } {
  const rect = scene.game.canvas.getBoundingClientRect();
  const k = rect.width / NATIVE_WIDTH;
  return { x: rect.left + x * k, y: rect.top + y * k };
}

/** Map a shop grid cell to page coordinates for pointer/e2e targeting. */
export function cellScreenPoint(
  scene: Phaser.Scene,
  x: number,
  y: number,
): { x: number; y: number } {
  return worldScreenPoint(
    scene,
    (x + 1) * TILE_SIZE + TILE_SIZE / 2,
    (y + 1) * TILE_SIZE + TILE_SIZE / 2,
  );
}

/** Map a world-space point (actor feet, pops) to page coordinates. */
export function worldScreenPoint(
  scene: Phaser.Scene,
  wx: number,
  wy: number,
): { x: number; y: number } {
  const cam = scene.cameras.main;
  const rect = scene.game.canvas.getBoundingClientRect();
  // The camera zoom already includes the canvas resolution, so scale from canvas pixels.
  const k = (cam.zoom * rect.width) / scene.scale.width;
  return {
    x: rect.left + (wx - cam.worldView.x) * k,
    y: rect.top + (wy - cam.worldView.y) * k,
  };
}
