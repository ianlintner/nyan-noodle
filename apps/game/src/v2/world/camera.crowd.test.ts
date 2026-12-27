import { describe, expect, it } from 'vitest';
import { NO_INSETS, ROOM_SIZES, computeViewport } from '../boot/viewport';
import { cameraScroll, cameraZoom, crowdSeatWindow, crowdZoom } from './camera';

describe('crowd framing', () => {
  it('widens the view only when four cats are waiting', () => {
    expect(crowdZoom(2, 3, 3)).toBe(2);
    expect(crowdZoom(2, 3, 4)).toBe(3);
    expect(crowdZoom(2, 2, 4)).toBe(2);
    expect(crowdZoom(5, 3, 4)).toBe(5);
  });

  it('frames the focused stool even when more than four cats wait', () => {
    expect(crowdSeatWindow([0, 1, 2, 3, 4, 5], null)).toEqual([0, 1, 2, 3]);
    expect(crowdSeatWindow([0, 1, 2, 3, 4, 5], 5)).toEqual([2, 3, 4, 5]);
    expect(crowdSeatWindow([0, 1, 2, 3, 4, 5], 0)).toEqual([0, 1, 2, 3]);
    expect(crowdSeatWindow([0, 1, 2, 3], 3)).toEqual([0, 1, 2, 3]);
  });

  it('keeps a focused edge stool on stage at the crowd zoom on every phone', () => {
    const phones: Array<[number, number, number]> = [
      [320, 480, 3],
      [320, 568, 2],
      [360, 640, 3],
      [375, 667, 2],
      [390, 844, 3],
      [412, 915, 3],
      [430, 932, 3],
    ];
    for (const [cssW, cssH, dpr] of phones) {
      const vp = computeViewport(cssW, cssH, dpr, NO_INSETS);
      const room = ROOM_SIZES['grand-hall'];
      const base = cameraZoom(vp.stage, room, vp.effDpr);
      const z = crowdZoom(base, vp.effDpr, 4);
      const seats = [0, 1, 2, 3].map((seat) => 48 + seat * 64);
      const focus = seats[0]!;
      const goal = { x: (seats[0]! + seats[3]!) / 2, y: 100 };
      const cam = cameraScroll(vp.stage, room, vp.effDpr, goal, false, z);
      const margin = 15;
      expect(focus, `${cssW}x${cssH}`).toBeGreaterThan(cam.scrollX - margin);
      expect(focus, `${cssW}x${cssH}`).toBeLessThan(cam.scrollX + vp.stage.w / z + margin);
    }
  });
});
