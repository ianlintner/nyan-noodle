/** Shared pixel check for the cart room's tiled floor (NN-FIX). */
import { expect } from '@playwright/test';
import { colourCount, type Pixels } from './pngPixels';

export function expectTexturedCartFloor(
  shot: Pixels,
  left: number,
  top: number,
  zoom: number,
  roomW: number,
  roomH: number,
): void {
  const slate = [0x3e, 0x44, 0x56];
  const cx = left + Math.floor((roomW * zoom) / 2);
  const cy = top + Math.floor((roomH * zoom) / 2);
  const centre = shot.pixel(cx, cy);
  expect(
    centre.every((v, i) => Math.abs(v - slate[i]!) <= 4),
    `cart-room centre is not the old flat slate plate (got ${centre.join(',')})`,
  ).toBe(false);
  expect(
    colourCount(shot, {
      x: Math.max(0, cx - 12 * zoom),
      y: Math.max(0, cy - 12 * zoom),
      w: 24 * zoom,
      h: 24 * zoom,
    }),
    'cart-room centre is textured floor',
  ).toBeGreaterThanOrEqual(2);
}
