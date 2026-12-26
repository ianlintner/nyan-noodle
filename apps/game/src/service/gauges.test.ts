import { describe, expect, it } from 'vitest';
import { CookGauges, NOODLE_ARM_SWEEP } from './gauges';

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
