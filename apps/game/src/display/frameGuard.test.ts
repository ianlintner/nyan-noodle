import { describe, expect, it } from 'vitest';
import { FrameGuard } from './frameGuard';

/** Run at a steady frame rate and return the time of the first signal, or null. */
function firstSignal(guard: FrameGuard, fps: number, seconds: number, from = 0): number | null {
  for (let t = from; t <= from + seconds * 1000; t += 1000 / fps) if (guard.tick(t)) return t;
  return null;
}

describe('FrameGuard', () => {
  it('stays quiet at normal and low-power frame rates', () => {
    expect(firstSignal(new FrameGuard(), 60, 10)).toBeNull();
    expect(firstSignal(new FrameGuard(), 30, 10)).toBeNull();
  });

  it('signals after about three slow seconds', () => {
    const at = firstSignal(new FrameGuard(), 8, 10);
    expect(at).toBeGreaterThanOrEqual(3000);
    expect(at).toBeLessThan(4000);
  });

  it('forgives a short slow spell and a hidden tab', () => {
    const guard = new FrameGuard();
    expect(firstSignal(guard, 8, 2)).toBeNull();
    expect(firstSignal(guard, 60, 2, 2010)).toBeNull();
    expect(firstSignal(guard, 8, 2, 4020)).toBeNull();
    expect(guard.tick(60_000)).toBe(false);
    expect(firstSignal(guard, 8, 2, 60_100)).toBeNull();
  });
});
