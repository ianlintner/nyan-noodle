import { describe, expect, it } from 'vitest';
import type { GainLike } from './synth';
import { shapeEnvelope } from './synth';

interface Call {
  readonly method: 'setValueAtTime' | 'linearRampToValueAtTime';
  readonly value: number;
  readonly when: number;
}

function recordingParam(): { param: GainLike['gain']; calls: Call[] } {
  const calls: Call[] = [];
  const param: GainLike['gain'] = {
    value: 1,
    setValueAtTime(value: number, when: number): void {
      calls.push({ method: 'setValueAtTime', value, when });
    },
    linearRampToValueAtTime(value: number, when: number): void {
      calls.push({ method: 'linearRampToValueAtTime', value, when });
    },
  };
  return { param, calls };
}

describe('shapeEnvelope', () => {
  it('ramps a full-length note with the standard attack and release', () => {
    const { param, calls } = recordingParam();
    shapeEnvelope(param, 0.1, 1, 1.55);
    expect(calls).toHaveLength(4);
    expect(calls[0]!.method).toBe('setValueAtTime');
    expect(calls[0]!.value).toBeCloseTo(0.0001);
    expect(calls[0]!.when).toBeCloseTo(1);
    expect(calls[1]!.method).toBe('linearRampToValueAtTime');
    expect(calls[1]!.value).toBeCloseTo(0.1);
    expect(calls[1]!.when).toBeCloseTo(1.006);
    expect(calls[2]!.method).toBe('setValueAtTime');
    expect(calls[2]!.value).toBeCloseTo(0.1);
    expect(calls[2]!.when).toBeCloseTo(1.51);
    expect(calls[3]!.method).toBe('linearRampToValueAtTime');
    expect(calls[3]!.value).toBeCloseTo(0.0001);
    expect(calls[3]!.when).toBeCloseTo(1.55);
  });

  it('shortens attack and release on a short note without crossing times', () => {
    const { param, calls } = recordingParam();
    shapeEnvelope(param, 0.08, 0, 0.035);
    expect(calls).toHaveLength(4);
    expect(calls[0]!.method).toBe('setValueAtTime');
    expect(calls[0]!.value).toBeCloseTo(0.0001);
    expect(calls[0]!.when).toBeCloseTo(0);
    expect(calls[1]!.method).toBe('linearRampToValueAtTime');
    expect(calls[1]!.value).toBeCloseTo(0.08);
    expect(calls[1]!.when).toBeCloseTo(0.006);
    expect(calls[2]!.method).toBe('setValueAtTime');
    expect(calls[2]!.value).toBeCloseTo(0.08);
    expect(calls[2]!.when).toBeCloseTo(0.0175);
    expect(calls[3]!.method).toBe('linearRampToValueAtTime');
    expect(calls[3]!.value).toBeCloseTo(0.0001);
    expect(calls[3]!.when).toBeCloseTo(0.035);
  });
});
