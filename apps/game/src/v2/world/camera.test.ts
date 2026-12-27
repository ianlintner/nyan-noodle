import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { NO_INSETS, ROOM_SIZES, computeViewport, type RoomId } from '../boot/viewport';
import { applyWorldCamera, cameraScroll, cameraZoom, type FollowTarget } from './camera';

type Case = {
  label: string;
  cssW: number;
  cssH: number;
  dpr: number;
  room: RoomId;
  fit: number;
  minZ: number;
  Z: number;
  scrollX: number;
  scrollY: number;
};

const rows: Case[] = [
  {
    label: '390x844@3',
    cssW: 390,
    cssH: 844,
    dpr: 3,
    room: 'cart',
    fit: 5,
    minZ: 2,
    Z: 5,
    scrollX: -5,
    scrollY: -6,
  },
  {
    label: '390x844@3',
    cssW: 390,
    cssH: 844,
    dpr: 3,
    room: 'grand-hall',
    fit: 2,
    minZ: 2,
    Z: 2,
    scrollX: -4.5,
    scrollY: -110.5,
  },
  {
    label: '360x640@3',
    cssW: 360,
    cssH: 640,
    dpr: 3,
    room: 'cart',
    fit: 3,
    minZ: 2,
    Z: 3,
    scrollX: -68,
    scrollY: -34,
  },
  {
    label: '360x640@3',
    cssW: 360,
    cssH: 640,
    dpr: 3,
    room: 'grand-hall',
    fit: 1,
    minZ: 2,
    Z: 2,
    scrollX: 18,
    scrollY: 0,
  },
  {
    label: '844x390@3',
    cssW: 844,
    cssH: 390,
    dpr: 3,
    room: 'cart',
    fit: 3,
    minZ: 2,
    Z: 3,
    scrollX: -99,
    scrollY: -37,
  },
  {
    label: '844x390@3',
    cssW: 844,
    cssH: 390,
    dpr: 3,
    room: 'grand-hall',
    fit: 2,
    minZ: 2,
    Z: 2,
    scrollX: -28.5,
    scrollY: -23.5,
  },
  {
    label: '820x1180@2',
    cssW: 820,
    cssH: 1180,
    dpr: 2,
    room: 'cart',
    fit: 4,
    minZ: 2,
    Z: 4,
    scrollX: -93,
    scrollY: -31,
  },
  {
    label: '820x1180@2',
    cssW: 820,
    cssH: 1180,
    dpr: 2,
    room: 'grand-hall',
    fit: 2,
    minZ: 2,
    Z: 2,
    scrollX: -122,
    scrollY: -94,
  },
  {
    label: '1366x768@1',
    cssW: 1366,
    cssH: 768,
    dpr: 1,
    room: 'cart',
    fit: 2,
    minZ: 1,
    Z: 2,
    scrollX: -109.5,
    scrollY: -46,
  },
  {
    label: '1366x768@1',
    cssW: 1366,
    cssH: 768,
    dpr: 1,
    room: 'grand-hall',
    fit: 1,
    minZ: 1,
    Z: 1,
    scrollX: -155,
    scrollY: -124,
  },
  {
    label: '1920x1080@1',
    cssW: 1920,
    cssH: 1080,
    dpr: 1,
    room: 'cart',
    fit: 3,
    minZ: 1,
    Z: 3,
    scrollX: -128,
    scrollY: -40,
  },
  {
    label: '1920x1080@1',
    cssW: 1920,
    cssH: 1080,
    dpr: 1,
    room: 'grand-hall',
    fit: 2,
    minZ: 1,
    Z: 2,
    scrollX: -72,
    scrollY: -28,
  },
  {
    label: '2560x1440@1',
    cssW: 2560,
    cssH: 1440,
    dpr: 1,
    room: 'cart',
    fit: 5,
    minZ: 1,
    Z: 5,
    scrollX: -72,
    scrollY: -5.2,
  },
  {
    label: '2560x1440@1',
    cssW: 2560,
    cssH: 1440,
    dpr: 1,
    room: 'grand-hall',
    fit: 2,
    minZ: 1,
    Z: 2,
    scrollX: -172,
    scrollY: -109,
  },
  {
    label: '3440x1440@1',
    cssW: 3440,
    cssH: 1440,
    dpr: 1,
    room: 'cart',
    fit: 5,
    minZ: 1,
    Z: 5,
    scrollX: -152,
    scrollY: -5.2,
  },
  {
    label: '3440x1440@1',
    cssW: 3440,
    cssH: 1440,
    dpr: 1,
    room: 'grand-hall',
    fit: 2,
    minZ: 1,
    Z: 2,
    scrollX: -372,
    scrollY: -109,
  },
];

const followRows: Array<{
  stage: { x: number; y: number; w: number; h: number };
  target: FollowTarget;
  Z: number;
  scrollX: number;
  scrollY: number;
}> = [
  {
    stage: { x: 0, y: 180, w: 1080, h: 972 },
    target: { x: 288, y: 224 },
    Z: 2,
    scrollX: 18,
    scrollY: 0,
  },
  {
    stage: { x: 0, y: 180, w: 1080, h: 972 },
    target: { x: 0, y: 0 },
    Z: 2,
    scrollX: 0,
    scrollY: 0,
  },
  {
    stage: { x: 0, y: 180, w: 1080, h: 972 },
    target: { x: 576, y: 448 },
    Z: 2,
    scrollX: 36,
    scrollY: 0,
  },
  {
    stage: { x: 0, y: 180, w: 1080, h: 972 },
    target: { x: 300, y: 100 },
    Z: 2,
    scrollX: 30,
    scrollY: 0,
  },
  {
    stage: { x: 0, y: 0, w: 400, h: 300 },
    target: { x: 288, y: 224 },
    Z: 2,
    scrollX: 188,
    scrollY: 149,
  },
  { stage: { x: 0, y: 0, w: 400, h: 300 }, target: { x: 0, y: 0 }, Z: 2, scrollX: 0, scrollY: 0 },
  {
    stage: { x: 0, y: 0, w: 400, h: 300 },
    target: { x: 576, y: 448 },
    Z: 2,
    scrollX: 376,
    scrollY: 298,
  },
  {
    stage: { x: 0, y: 0, w: 400, h: 300 },
    target: { x: 300, y: 100 },
    Z: 2,
    scrollX: 200,
    scrollY: 25,
  },
];

describe('world camera at whole-number device-pixel zoom', () => {
  it.each(rows)('$label $room', (row) => {
    const vp = computeViewport(row.cssW, row.cssH, row.dpr, NO_INSETS);
    const room = ROOM_SIZES[row.room];
    expect(Math.min(Math.floor(vp.stage.w / room.w), Math.floor(vp.stage.h / room.h))).toBe(
      row.fit,
    );
    expect(Math.ceil((20 * vp.effDpr) / 32)).toBe(row.minZ);
    expect(cameraZoom(vp.stage, room, vp.effDpr)).toBe(row.Z);
    const cam = cameraScroll(vp.stage, room, vp.effDpr);
    expect(cam.zoom).toBe(row.Z);
    expect(cam.scrollX).toBeCloseTo(row.scrollX, 5);
    expect(cam.scrollY).toBeCloseTo(row.scrollY, 5);
    expect(Number.isInteger(cam.scrollX * cam.zoom)).toBe(true);
    expect(Number.isInteger(cam.scrollY * cam.zoom)).toBe(true);
  });

  it.each(followRows)('follow/clamp stage $stage at $target', (row) => {
    const room = ROOM_SIZES['grand-hall'];
    const cam = cameraScroll(row.stage, room, 3, row.target);
    expect(cam.zoom).toBe(row.Z);
    expect(cam.scrollX).toBeCloseTo(row.scrollX, 5);
    expect(cam.scrollY).toBeCloseTo(row.scrollY, 5);
    expect(Number.isInteger(cam.scrollX * cam.zoom)).toBe(true);
    expect(Number.isInteger(cam.scrollY * cam.zoom)).toBe(true);
  });

  it('keeps the whole room inside the stage whenever Z equals fit', () => {
    for (const row of rows.filter((r) => r.Z === r.fit)) {
      const vp = computeViewport(row.cssW, row.cssH, row.dpr, NO_INSETS);
      const room = ROOM_SIZES[row.room];
      const cam = cameraScroll(vp.stage, room, vp.effDpr);
      // With origin (0,0), a room texel at 0 draws at stage origin - scroll * Z.
      const left = vp.stage.x - cam.scrollX * cam.zoom;
      const top = vp.stage.y - cam.scrollY * cam.zoom;
      const right = left + room.w * cam.zoom;
      const bottom = top + room.h * cam.zoom;
      expect(left).toBeGreaterThanOrEqual(vp.stage.x - 1e-9);
      expect(top).toBeGreaterThanOrEqual(vp.stage.y - 1e-9);
      expect(right).toBeLessThanOrEqual(vp.stage.x + vp.stage.w + 1e-9);
      expect(bottom).toBeLessThanOrEqual(vp.stage.y + vp.stage.h + 1e-9);
    }
  });

  it('centres on the room by default at fit zoom', () => {
    const vp = computeViewport(390, 844, 3, NO_INSETS);
    expect(cameraScroll(vp.stage, ROOM_SIZES.cart, vp.effDpr)).toEqual(
      cameraScroll(vp.stage, ROOM_SIZES.cart, vp.effDpr, { x: 112, y: 128 }),
    );
  });

  it('anchors a fitted desktop cart to the bottom of the tall stage', () => {
    for (const [cssW, cssH, z] of [
      [1366, 768, 2],
      [1920, 1080, 3],
    ] as const) {
      const vp = computeViewport(cssW, cssH, 1, NO_INSETS);
      const room = ROOM_SIZES.cart;
      const centred = cameraScroll(vp.stage, room, vp.effDpr);
      const anchored = cameraScroll(vp.stage, room, vp.effDpr, undefined, true);
      expect(anchored.zoom).toBe(z);
      expect(anchored.scrollY).toBeLessThan(centred.scrollY);
      expect(vp.stage.y - anchored.scrollY * z + room.h * z).toBe(vp.stage.y + vp.stage.h);
      expect(Number.isInteger(anchored.scrollY * z)).toBe(true);
    }
  });

  it('clips the camera to the stage and pins the origin to device pixels', () => {
    const vp = computeViewport(390, 844, 3, NO_INSETS);
    const cam = {
      setViewport: vi.fn(() => cam),
      setOrigin: vi.fn(() => cam),
      setZoom: vi.fn(() => cam),
      setScroll: vi.fn(() => cam),
    };
    const model = applyWorldCamera(
      cam as unknown as Phaser.Cameras.Scene2D.Camera,
      vp.stage,
      ROOM_SIZES.cart,
      vp.effDpr,
    );
    expect(cam.setViewport).toHaveBeenCalledWith(vp.stage.x, vp.stage.y, vp.stage.w, vp.stage.h);
    expect(cam.setOrigin).toHaveBeenCalledWith(0, 0);
    expect(cam.setZoom).toHaveBeenCalledWith(5);
    expect(cam.setScroll).toHaveBeenCalledWith(model.scrollX, model.scrollY);
  });

  it('snaps follow scroll before clamping to the room edge', () => {
    // Fractional stage width makes the clamp maximum fall off the 1/Z grid.
    const stage = { x: 0, y: 0, w: 100.4, h: 100 };
    const room = ROOM_SIZES.cart;
    const cam = cameraScroll(stage, room, 3, { x: room.w, y: room.h });
    expect(cam.zoom).toBe(2);
    const maxX = Math.floor((room.w - stage.w / cam.zoom) * cam.zoom) / cam.zoom;
    expect(cam.scrollX).toBeCloseTo(maxX, 9);
    expect(Number.isInteger(cam.scrollX * cam.zoom)).toBe(true);
    expect(cam.scrollX * cam.zoom).toBeLessThanOrEqual(room.w * cam.zoom - stage.w);
  });

  it('applies a clamped follow scroll to the camera', () => {
    const stage = { x: 0, y: 0, w: 400, h: 300 };
    const cam = {
      setViewport: vi.fn(() => cam),
      setOrigin: vi.fn(() => cam),
      setZoom: vi.fn(() => cam),
      setScroll: vi.fn(() => cam),
    };
    applyWorldCamera(
      cam as unknown as Phaser.Cameras.Scene2D.Camera,
      stage,
      ROOM_SIZES['grand-hall'],
      3,
      { x: 300, y: 100 },
    );
    expect(cam.setScroll).toHaveBeenCalledWith(200, 25);
  });
});
