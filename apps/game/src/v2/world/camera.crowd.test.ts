import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { NO_INSETS, ROOM_SIZES, computeViewport } from '../boot/viewport';
import { applyWorldCamera, cameraZoom, crowdZoom, fitCrowd } from './camera';

const PHONE = computeViewport(390, 844, 3, NO_INSETS);

describe('crowd camera for four waiting cats on a phone', () => {
  it('widens the zoom only when the four tap boxes collide at the fit zoom', () => {
    const room = ROOM_SIZES['grand-hall'];
    const fit = cameraZoom(PHONE.stage, room, PHONE.effDpr);
    // Four 30 UI px boxes plus 8 CSS px gaps need 30 * 5 + 24 = 174 device px between boxes.
    expect(crowdZoom(30, PHONE.effDpr, PHONE.uiZoom, fit)).toBe(3);
    // A room with room for four keeps the fit zoom.
    expect(crowdZoom(30, PHONE.effDpr, PHONE.uiZoom, 9)).toBe(9);
    // The widened zoom really puts the four boxes far enough apart.
    expect(64 * 3).toBeGreaterThanOrEqual(30 * PHONE.uiZoom + 8 * PHONE.effDpr);
  });

  it('gives the pitch zoom, the zoom at which neighbouring boxes are far enough apart', () => {
    // 375x667@2 low quality: boxes 30 UI px at 2x, gaps 8 CSS px -> 60 + 8 = 68 device px.
    // Neighbouring stools are 64 texels apart, so the pitch zoom is 2.
    const phone = computeViewport(375, 667, 2, NO_INSETS, { quality: 'low' });
    expect([phone.stage.w, phone.stage.h, phone.uiZoom]).toEqual([375, 328, 2]);
    expect(crowdZoom(30, phone.effDpr, phone.uiZoom, 1)).toBe(2);
    // A phone whose boxes already fit at the fit zoom keeps it.
    expect(crowdZoom(30, PHONE.effDpr, PHONE.uiZoom, 9)).toBe(9);
    // Whether a zoom is actually used is the planner's call: `crowdPlanZoom` in
    // worldTargets tries the fit zoom first, and the planner holds all four boxes there on
    // the low-quality phone even though the pitch zoom is 2 (see worldTargets.crowd.test).
    expect(crowdZoom(30, 1, 1, 1)).toBe(1);
  });

  it('frames the focused cat even when a longer run of waiting cats sits elsewhere', () => {
    // A 128-texel picture (zoom 3 on a 384 px stage) holds two cats of a 64-texel row.
    // Waiting cats 0, 1, 2 and 15: the longest run is [0, 1, 2] (seats 0-2), but the
    // focused cat is 15 and must stay in the picture.
    const tight = { x: 0, y: 0, w: 384, h: 600 };
    const room = { w: 576, h: 448 };
    const row = [48, 112, 176, 240, 304, 368, 432, 496].map((x) => ({ x, y: 100 }));
    const focus = { x: 528, y: 100 };
    const centre = fitCrowd(tight, room, 3, [...row.slice(0, 3), { x: 528, y: 100 }], focus)!;
    const half = tight.w / 3 / 2;
    expect(centre.x).toBeGreaterThanOrEqual(528 - half - 0.001);
    expect(centre.x).toBeLessThanOrEqual(528 + half + 0.001);
    // Two runs of the same length: the first one is centred.
    const two = fitCrowd(
      tight,
      { w: 900, h: 900 },
      3,
      [
        { x: 100, y: 200 },
        { x: 150, y: 200 },
        { x: 500, y: 200 },
        { x: 550, y: 200 },
      ],
      null,
    );
    expect(two!.x).toBeCloseTo(125);
    // No waiting cats: the focused cat alone is framed; nothing at all is null.
    expect(fitCrowd(tight, room, 3, [], { x: 300, y: 200 })).toEqual({ x: 300, y: 200 });
    expect(fitCrowd(tight, room, 3, [], null)).toBeNull();
  });

  it('keeps the focused cat in the picture when it sits on another row than the longest run', () => {
    // The picture holds 128 x 200 texels. The longest run on the x-axis is row y=100
    // (cats at x=48, 112, 176, 240). The focused cat is at x=150 but on the lower row
    // y=380: axis-local reasoning would centre on y=100 and lose it vertically.
    const picture = { x: 0, y: 0, w: 384, h: 600 };
    const room = { w: 576, h: 448 };
    const waiting = [
      { x: 48, y: 100 },
      { x: 112, y: 100 },
      { x: 176, y: 100 },
      { x: 240, y: 100 },
      { x: 150, y: 380 },
    ];
    const focus = { x: 150, y: 380 };
    const centre = fitCrowd(picture, room, 3, waiting, focus)!;
    expect(Math.abs(focus.x - centre.x)).toBeLessThanOrEqual(384 / 3 / 2 + 0.001);
    expect(Math.abs(focus.y - centre.y)).toBeLessThanOrEqual(600 / 3 / 2 + 0.001);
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
