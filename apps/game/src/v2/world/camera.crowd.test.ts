import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { NO_INSETS, ROOM_SIZES, computeViewport } from '../boot/viewport';
import { applyWorldCamera, cameraZoom, crowdTarget, crowdZoom } from './camera';

describe('crowd camera for four waiting cats on a phone', () => {
  it('widens the zoom only when the four tap boxes collide at the fit zoom', () => {
    const phone = computeViewport(390, 844, 3, NO_INSETS);
    const room = ROOM_SIZES['grand-hall'];
    const fit = cameraZoom(phone.stage, room, phone.effDpr);
    // Four 30 UI px boxes plus 8 CSS px gaps need 30 * 5 + 24 = 174 device px between boxes.
    expect(crowdZoom(30, phone.effDpr, phone.uiZoom, fit)).toBe(3);
    // A room with room for four keeps the fit zoom.
    expect(crowdZoom(30, phone.effDpr, phone.uiZoom, 9)).toBe(9);
    // The widened zoom really puts the four boxes far enough apart.
    expect(64 * 3).toBeGreaterThanOrEqual(30 * phone.uiZoom + 8 * phone.effDpr);
  });

  it('centres the group of waiting cats and stays inside the room', () => {
    const phone = computeViewport(390, 844, 3, NO_INSETS);
    const room = ROOM_SIZES['grand-hall'];
    const waiting = [48, 112, 176, 240].map((x) => ({ x, y: 192 }));
    // The four cats span 192 texels, less than the 390-texel picture at zoom 3: the whole
    // group is framed, pulled to the left wall so the picture never leaves the room.
    const centre = crowdTarget(phone.stage, room, 3, waiting, { x: 240, y: 192 });
    expect(centre).not.toBeNull();
    expect(centre!.x).toBeCloseTo(phone.stage.w / 3 / 2);
    // A group in the middle of a narrow room is centred on itself.
    const narrow = { w: 900, h: 900 };
    const wide = crowdTarget({ x: 0, y: 0, w: 600, h: 600 }, narrow, 3, waiting, null);
    expect(wide!.x).toBeCloseTo(144);
    expect(wide!.y).toBeCloseTo(192);
    // The focused cat keeps its run when two runs are as long: in a 128-texel picture the
    // pairs [40, 90] and [400, 450] both fit, and focus on 450 picks the right one.
    const tight = { x: 0, y: 0, w: 384, h: 600 };
    const two = crowdTarget(
      tight,
      { w: 900, h: 900 },
      3,
      [
        { x: 100, y: 200 },
        { x: 150, y: 200 },
        { x: 500, y: 200 },
        { x: 550, y: 200 },
      ],
      { x: 550, y: 200 },
    );
    expect(two!.x).toBeCloseTo(525);
    expect(crowdTarget(phone.stage, room, 3, [], null)).toBeNull();
  });

  it('applies the widened zoom to the camera when given one', () => {
    const stage = { x: 0, y: 0, w: 390, h: 844 };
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
      { x: 144, y: 100 },
      false,
      3,
    );
    expect(cam.setZoom).toHaveBeenCalledWith(3);
  });
});
