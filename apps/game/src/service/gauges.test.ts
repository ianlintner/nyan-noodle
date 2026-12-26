import { describe, expect, it } from 'vitest';
import { CookGauges, frameElapsedMs, NOODLE_ARM_SWEEP } from './gauges';

/** Heat samples taken over one second of holding, on a display running at `fps`. */
function samplesInOneSecond(fps: number): number {
  const gauges = new CookGauges();
  let samples = 0;
  for (let i = 0; i < fps; i++) {
    gauges.heatFor(1000 / fps, true, 0, () => {
      samples += 1;
      return true;
    });
  }
  return samples;
}

describe('broth hold', () => {
  it('does not start until the player turns the heat on', () => {
    const gauges = new CookGauges();
    let samples = 0;
    const count = (): boolean => {
      samples += 1;
      return true;
    };
    for (let i = 0; i < 300; i++) gauges.heatFor(16, false, i, count);
    expect(samples).toBe(0);
    expect(gauges.heat).toBe(0.5);
    gauges.heatFor(17, true, 0, count);
    expect(samples).toBe(1);
    // Once lit it keeps running when the player lets go, so the needle can fall back.
    gauges.heatFor(17, false, 0, count);
    expect(samples).toBe(2);
  });

  it('gives every screen the same time to cook, whatever its refresh rate', () => {
    for (const fps of [30, 60, 120, 144])
      expect(Math.abs(samplesInOneSecond(fps) - 60), `${fps} fps`).toBeLessThanOrEqual(1);
  });

  it('does not burn through the hold after a stalled frame', () => {
    const gauges = new CookGauges();
    let samples = 0;
    gauges.heatFor(5000, true, 0, () => {
      samples += 1;
      return true;
    });
    expect(samples).toBeLessThanOrEqual(6);
  });

  it('stops sampling the moment the hold is complete', () => {
    const gauges = new CookGauges();
    let samples = 0;
    gauges.heatFor(100, true, 0, () => ++samples < 2);
    expect(samples).toBe(2);
  });
});

/**
 * Phaser 4 smooths `Scene.update`'s delta over the last ten frames: a 2500 ms
 * reading pause is spread over the following frames instead of arriving at once.
 * `TimeStep.rawDelta` is the unsmoothed elapsed time for the same frame.
 */
function smoothedFrames(fps: number, pauseMs: number): number[] {
  const frame = 1000 / fps;
  const history = Array(10).fill(frame) as number[];
  let idx = 0;
  const raw = [frame, pauseMs, ...Array(fps).fill(frame)];
  return raw.map((delta) => {
    history[idx] = delta;
    idx = (idx + 1) % history.length;
    return history.reduce((a, b) => a + b, 0) / history.length;
  });
}

describe('Phaser-to-scene timing boundary', () => {
  it('keeps the hold wall-clock length on every refresh rate after a reading pause', () => {
    const counts: number[] = [];
    for (const fps of [30, 60, 120]) {
      const gauges = new CookGauges();
      const smoothed = smoothedFrames(fps, 2500);
      let samples = 0;
      for (let i = 0; i < smoothed.length; i++) {
        const elapsed = frameElapsedMs(i === 1 ? 2500 : 1000 / fps, smoothed[i]!);
        gauges.heatFor(elapsed, true, 0, () => {
          samples += 1;
          return true;
        });
      }
      // One second of wall clock gives ~60 samples plus at most one capped
      // 100 ms frame for the pause, however long the reading pause lasted.
      expect(samples, `${fps} fps`).toBeGreaterThanOrEqual(64);
      expect(samples, `${fps} fps`).toBeLessThanOrEqual(69);
      counts.push(samples);
    }
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
  });

  it('caps a stalled raw frame instead of spreading it into extra samples', () => {
    const fps = 60;
    const smoothed = smoothedFrames(fps, 500);
    const counts: Record<string, number> = {};
    for (const useRaw of [true, false]) {
      const gauges = new CookGauges();
      let samples = 0;
      for (let i = 0; i < smoothed.length; i++) {
        const raw = i === 1 ? 500 : 1000 / fps;
        const elapsed = frameElapsedMs(useRaw ? raw : NaN, smoothed[i]!);
        gauges.heatFor(elapsed, true, 0, () => {
          samples += 1;
          return true;
        });
      }
      counts[useRaw ? 'raw' : 'smoothed'] = samples;
    }
    // The 500 ms stall is capped to 100 ms by heatFor: six samples in that frame,
    // not the extra ones the smoothed average spreads into the following frames.
    expect(counts.raw).toBeLessThanOrEqual(67);
    expect(counts.smoothed!).toBeGreaterThan(counts.raw!);
  });

  it('falls back to the scene delta when a loop has no raw elapsed time', () => {
    expect(frameElapsedMs(16.7, 33)).toBe(16.7);
    expect(frameElapsedMs(NaN, 33)).toBe(33);
    expect(frameElapsedMs(-1, 33)).toBe(33);
  });
});

describe('noodle stop', () => {
  it('ignores a press left over from heating the broth, then accepts one', () => {
    const gauges = new CookGauges();
    expect(gauges.canStop).toBe(false);
    gauges.sweepFor(200);
    expect(gauges.canStop).toBe(false);
    gauges.sweepFor(2400 * NOODLE_ARM_SWEEP);
    expect(gauges.canStop).toBe(true);
  });

  it('stays live on later passes and re-arms for the next bowl', () => {
    const gauges = new CookGauges();
    gauges.sweepFor(1200);
    gauges.sweepFor(1300); // wrapped back to the start of the bar
    expect(gauges.sweep).toBeLessThan(NOODLE_ARM_SWEEP);
    expect(gauges.canStop).toBe(true);
    gauges.reset();
    expect(gauges.canStop).toBe(false);
  });
});
