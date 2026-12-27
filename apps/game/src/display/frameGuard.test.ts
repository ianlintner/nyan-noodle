import { describe, expect, it } from 'vitest';
import { FrameGuard } from './frameGuard';

/** Run at a steady frame rate and return the time of the first signal, or null. */
function firstSignal(
  guard: FrameGuard,
  fps: number,
  seconds: number,
  from = 0,
  visible = true,
): number | null {
  for (let t = from; t <= from + seconds * 1000; t += 1000 / fps)
    if (guard.tick(t, visible)) return t;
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

  it('signals at sustained frame rates just above and below one second per frame', () => {
    // A visible page drawing at 1 fps is slow, even though every gap exceeds one second.
    for (const ms of [1000, 1100]) {
      const guard = new FrameGuard();
      guard.tick(0);
      let at: number | null = null;
      for (let i = 1; i <= 6; i++) if (guard.tick(i * ms) && at === null) at = i * ms;
      expect(at, `${ms} ms per frame`).toBe(3 * ms);
    }
  });

  it('forgives a short slow spell and a hidden tab', () => {
    const guard = new FrameGuard();
    expect(firstSignal(guard, 8, 2)).toBeNull();
    expect(firstSignal(guard, 60, 2, 2010)).toBeNull();
    expect(firstSignal(guard, 8, 2, 4020)).toBeNull();
    // A hidden tab stops drawing entirely: the six-second absence is not slow rendering.
    expect(guard.tick(60_000, false)).toBe(false);
    expect(firstSignal(guard, 8, 2, 60_100)).toBeNull();
  });

  it('ignores the time a tab was hidden, when no frame was drawn while it was away', () => {
    // This is what browsers do: no tick at all until the page is visible again.
    const page = new EventTarget();
    const guard = new FrameGuard(page);
    expect(firstSignal(guard, 8, 2)).toBeNull();
    page.dispatchEvent(new Event('visibilitychange')); // hidden
    page.dispatchEvent(new Event('visibilitychange')); // back
    expect(guard.tick(60_000, true)).toBe(false);
    // The slow spell before leaving is forgotten too, and real slowness is still noticed.
    expect(firstSignal(guard, 8, 2, 60_125)).toBeNull();
    expect(firstSignal(guard, 8, 4, 62_250)).not.toBeNull();
  });

  it('treats one long pause, such as laptop sleep, as a single hitch', () => {
    const guard = new FrameGuard();
    expect(firstSignal(guard, 60, 2)).toBeNull();
    expect(guard.tick(3_600_000, true)).toBe(false);
    expect(firstSignal(guard, 60, 5, 3_600_017)).toBeNull();
  });

  it('resets its slow streak when the page is hidden mid-slump', () => {
    const guard = new FrameGuard();
    expect(guard.tick(1000)).toBe(false);
    expect(guard.tick(2000)).toBe(false);
    expect(guard.tick(3000, false)).toBe(false);
    expect(guard.tick(4000)).toBe(false);
    expect(guard.tick(5000)).toBe(false);
    expect(guard.tick(6000)).toBe(true);
  });
});
