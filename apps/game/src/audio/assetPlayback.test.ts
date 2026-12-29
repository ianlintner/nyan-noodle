import { describe, expect, it, vi } from 'vitest';
import { isPlayableSlice, prepareAssetCue } from './assetPlayback';
import type { AudioBufferLike, AudioContextLike, AudioNodeLike } from './synth';

function makeRig() {
  const oscillators: Array<{ started: number[]; stopped: number[] }> = [];
  const sources: Array<{
    buffer: AudioBufferLike | null;
    loop: boolean;
    started: Array<unknown[]>;
    stopped: number[];
    disconnected: boolean;
    onended: (() => void) | null;
    connected: AudioNodeLike[];
  }> = [];
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  });
  const bus = { gain: param(), connect: vi.fn(), disconnect: vi.fn() };
  const ctx: AudioContextLike = {
    currentTime: 5,
    sampleRate: 48000,
    destination: { connect() {}, disconnect() {} },
    createGain: () => ({ gain: param(), connect() {}, disconnect() {} }),
    createOscillator: () => {
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: param(),
        started: [] as number[],
        stopped: [] as number[],
        connect() {},
        disconnect() {},
        start: (w = 0) => osc.started.push(w),
        stop: (w = 0) => osc.stopped.push(w),
      };
      oscillators.push(osc);
      return osc;
    },
    createBufferSource: () => {
      const src = {
        buffer: null as AudioBufferLike | null,
        loop: true,
        started: [] as Array<unknown[]>,
        stopped: [] as number[],
        disconnected: false,
        onended: null as (() => void) | null,
        connected: [] as AudioNodeLike[],
        connect: (dest: AudioNodeLike) => src.connected.push(dest),
        disconnect: () => (src.disconnected = true),
        start: (...args: unknown[]) => src.started.push(args),
        stop: (w = 0) => src.stopped.push(w),
      };
      sources.push(src);
      return src;
    },
    createBuffer: (_c, length, rate) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: async () => undefined,
  };
  return { ctx, bus, oscillators, sources };
}

const makeBuffer = (duration: number): AudioBufferLike => ({
  duration,
  getChannelData: () => new Float32Array(1),
});

describe('assetPlayback', () => {
  it('validates playable slices strictly against buffer duration', () => {
    const buffer = makeBuffer(0.2);
    expect(isPlayableSlice({ buffer, startSeconds: 0, durationSeconds: 0.05 })).toBe(true);
    expect(isPlayableSlice({ buffer, startSeconds: 0.15, durationSeconds: 0.05 })).toBe(true);
    expect(isPlayableSlice({ buffer, startSeconds: -0.01, durationSeconds: 0.05 })).toBe(false);
    expect(isPlayableSlice({ buffer, startSeconds: 0, durationSeconds: 0 })).toBe(false);
    expect(isPlayableSlice({ buffer, startSeconds: 0, durationSeconds: 0.25 })).toBe(false);
    expect(isPlayableSlice({ buffer, startSeconds: Number.NaN, durationSeconds: 0.05 })).toBe(
      false,
    );
    expect(isPlayableSlice(null)).toBe(false);
  });

  it('starts exactly one buffer slice with validated offset/duration and never runs synth fallback', async () => {
    const { ctx, bus, oscillators, sources } = makeRig();
    const buffer = makeBuffer(0.2);
    const onFallback = vi.fn();
    const cue = prepareAssetCue(
      ctx,
      bus,
      'coins',
      {
        get: (id) =>
          id === 'coins' ? { buffer, startSeconds: 0.02, durationSeconds: 0.05 } : null,
      },
      10,
      onFallback,
    );
    expect(cue.endTime).toBeCloseTo(10.05);
    expect(oscillators).toHaveLength(0);
    expect(onFallback).not.toHaveBeenCalled();
    expect(sources[0]?.started).toEqual([]);
    cue.activate();
    expect(sources).toHaveLength(1);
    expect(sources[0]?.buffer).toBe(buffer);
    expect(sources[0]?.loop).toBe(false);
    expect(sources[0]?.connected).toEqual([bus]);
    expect(sources[0]?.started).toEqual([[10, 0.02, 0.05]]);
    sources[0]?.onended?.();
    await cue.ended;
    expect(sources[0]?.disconnected).toBe(true);
  });

  it('falls back once to synth when slice is missing or invalid', () => {
    const { ctx, bus, oscillators, sources } = makeRig();
    const onFallback = vi.fn();
    const missing = prepareAssetCue(ctx, bus, 'coins', { get: () => null }, 5, onFallback);
    missing.activate();
    expect(sources).toHaveLength(0);
    expect(oscillators).toHaveLength(2);
    expect(onFallback).toHaveBeenCalledTimes(1);

    const invalid = prepareAssetCue(
      ctx,
      bus,
      'click',
      { get: () => ({ buffer: makeBuffer(0.1), startSeconds: 0, durationSeconds: 10 }) },
      5,
      onFallback,
    );
    invalid.activate();
    expect(sources).toHaveLength(0);
    expect(oscillators).toHaveLength(3);
    expect(onFallback).toHaveBeenCalledTimes(2);
  });

  it('cleans up cleanly when stopped before or after activation and never double-stops', async () => {
    const { ctx, bus, sources } = makeRig();
    const lookup = {
      get: () => ({ buffer: makeBuffer(0.2), startSeconds: 0, durationSeconds: 0.05 }),
    };
    const before = prepareAssetCue(ctx, bus, 'coins', lookup, 5);
    before.stop();
    before.activate();
    await before.ended;
    expect(sources[0]?.started).toEqual([]);
    expect(sources[0]?.stopped).toEqual([]);
    expect(sources[0]?.disconnected).toBe(true);

    const after = prepareAssetCue(ctx, bus, 'coins', lookup, 5);
    after.activate();
    after.stop();
    after.stop();
    await after.ended;
    expect(sources[1]?.stopped).toEqual([5]);
    expect(sources[1]?.disconnected).toBe(true);
  });

  it('falls back to synth if createBufferSource throws before activation', () => {
    const { ctx, bus, oscillators } = makeRig();
    const onFallback = vi.fn();
    vi.spyOn(ctx, 'createBufferSource').mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const cue = prepareAssetCue(
      ctx,
      bus,
      'click',
      { get: () => ({ buffer: makeBuffer(0.2), startSeconds: 0, durationSeconds: 0.05 }) },
      5,
      onFallback,
    );
    cue.activate();
    expect(onFallback).toHaveBeenCalledWith('click');
    expect(oscillators).toHaveLength(1);
  });
});
