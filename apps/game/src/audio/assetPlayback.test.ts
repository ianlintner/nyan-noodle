import { describe, expect, it, vi } from 'vitest';
import { isPlayableSlice, prepareAssetCue } from './assetPlayback';
import { AudioManager } from './manager';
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
    expect(isPlayableSlice({ buffer, startSeconds: 0.2, durationSeconds: 1e-7 })).toBe(false);
    expect(isPlayableSlice({ buffer, startSeconds: 0.2 + 1e-7, durationSeconds: 1e-7 })).toBe(
      false,
    );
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

  it('falls back to synth once when slice offset is at buffer end within epsilon', () => {
    const { ctx, bus, oscillators, sources } = makeRig();
    const onFallback = vi.fn();
    const cue = prepareAssetCue(
      ctx,
      bus,
      'click',
      { get: () => ({ buffer: makeBuffer(0.2), startSeconds: 0.2, durationSeconds: 1e-7 }) },
      5,
      onFallback,
    );
    cue.activate();
    expect(sources).toHaveLength(0);
    expect(oscillators).toHaveLength(1);
    expect(onFallback).toHaveBeenCalledWith('click');
  });

  it('falls back to synth and delegates stop/ended when BufferSource.start throws', async () => {
    const { ctx, bus, oscillators, sources } = makeRig();
    const onFallback = vi.fn();
    const makeSrc = ctx.createBufferSource;
    vi.spyOn(ctx, 'createBufferSource').mockImplementationOnce(() => {
      const src = makeSrc.call(ctx);
      vi.spyOn(src, 'start').mockImplementation(() => {
        throw new Error('RangeError');
      });
      return src;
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
    expect(onFallback).toHaveBeenCalledTimes(1);
    expect(onFallback).toHaveBeenCalledWith('click');
    expect(sources[0]?.disconnected).toBe(true);
    expect(oscillators).toHaveLength(1);
    expect(oscillators[0]?.started).toEqual([5]);
    expect(cue.endTime).toBeCloseTo(5.045, 6);
    cue.stop();
    await cue.ended;
    expect(oscillators[0]?.stopped).toContain(5);
  });
});

describe('AudioManager loader integration', () => {
  const entry = (id: string, phase: 0 | 1 | 2, dur = 0.05) => ({
    id,
    phase,
    webm: `assets/audio/${id}.webm`,
    m4a: `assets/audio/${id}.m4a`,
    startSeconds: 0,
    durationSeconds: dur,
  });

  it('falls back to exactly one synth cue after dual 404 without retrying', async () => {
    const { ctx, oscillators, sources } = makeRig();
    Object.assign(ctx, { decodeAudioData: vi.fn(async () => makeBuffer(4)) });
    const fetch = vi.fn(async () => new Response('missing', { status: 404 }));
    const m = new AudioManager(() => ctx, undefined, undefined, {
      baseUrl: '/nyan-noodle/',
      fetch,
      manifest: [entry('coins', 0)],
    });
    m.enableLiveRuntime();
    await m.unlock();
    await vi.waitFor(() => expect(m.snapshot().loader.failed).toBe(1));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(m.play('coins')).toBe(true);
    expect([sources.length, oscillators.length]).toEqual([0, 2]);
    expect(m.snapshot().loader).toMatchObject({ webmFailed: 1, m4aFailed: 1, synthFallbacks: 1 });
    m.disposeLiveRuntime();
  });

  it('re-admits synth fallback with its full duration when a short sample throws on start()', async () => {
    const { ctx, oscillators, sources } = makeRig();
    Object.assign(ctx, { decodeAudioData: vi.fn(async () => makeBuffer(0.2)) });
    const makeSrc = ctx.createBufferSource;
    vi.spyOn(ctx, 'createBufferSource').mockImplementation(() => {
      const src = makeSrc.call(ctx);
      vi.spyOn(src, 'start').mockImplementation(() => {
        throw new Error('RangeError');
      });
      return src;
    });
    let wallMs = 0;
    const fetch = vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 }));
    const m = new AudioManager(
      () => ctx,
      () => wallMs,
      undefined,
      { baseUrl: '/nyan-noodle/', fetch, manifest: [entry('coins', 0, 0.01)] },
    );
    m.enableLiveRuntime();
    await m.unlock();
    await vi.waitFor(() => expect(m.snapshot().loader.loaded).toBe(1));
    expect(m.play('coins')).toBe(true);
    expect(sources[0]?.disconnected).toBe(true);
    expect(oscillators).toHaveLength(2);
    expect(m.snapshot().loader.synthFallbacks).toBe(1);
    // Past the rejected 10 ms sample deadline, both synth notes (80 ms / 200 ms) must stay active.
    wallMs = 11;
    Object.assign(ctx, { currentTime: 5.011 });
    expect(m.snapshot().activeVoices).toBe(1);
    expect(oscillators[0]?.stopped).toHaveLength(1);
    expect(oscillators[0]?.stopped[0]).toBeCloseTo(5.08, 6);
    expect(oscillators[1]?.stopped).toHaveLength(1);
    expect(oscillators[1]?.stopped[0]).toBeCloseTo(5.2, 6);
    // At 199 ms still active; at 200 ms the voice sweep releases the cue.
    wallMs = 199;
    Object.assign(ctx, { currentTime: 5.199 });
    expect(m.snapshot().activeVoices).toBe(1);
    wallMs = 200;
    Object.assign(ctx, { currentTime: 5.2 });
    expect(m.snapshot().activeVoices).toBe(0);
    m.disposeLiveRuntime();
  });

  it('chains phase 1 after phase 0, loads phase 2 on demand, and wires stems on classic reuse', async () => {
    const { ctx, oscillators, sources } = makeRig();
    Object.assign(ctx, { decodeAudioData: vi.fn(async () => makeBuffer(4)) });
    const fetched: string[] = [];
    const fetch = vi.fn(async (url: string) => {
      fetched.push(url);
      return new Response(new Uint8Array([1]), { status: 200 });
    });
    const timer = { every: vi.fn(() => () => undefined) };
    const manifest = [
      entry('coins', 0),
      entry('music/service/base', 1, 3),
      entry('music/festival/lead', 2, 3),
    ];
    const m = new AudioManager(
      () => ctx,
      () => 0,
      timer,
      { baseUrl: '/nyan-noodle/', fetch, manifest },
    );
    await m.unlock(); // classic unlock first (no compressor -> classic graph reused)
    m.enableLiveRuntime();
    await vi.waitFor(() => expect(m.snapshot().loader.loaded).toBe(2));
    expect(fetched.some((u) => u.includes('festival'))).toBe(false);
    m.setMusicState('service');
    m.startMusic();
    expect(sources.length).toBeGreaterThan(0);
    expect(oscillators).toHaveLength(0);
    m.setMusicState('festival');
    await vi.waitFor(() => expect(m.snapshot().loader.loaded).toBe(3));
    // Dispose resets intent; re-enabling on the same classic graph reloads p0+p1 and wires stems.
    const beforeRe = sources.length;
    m.disposeLiveRuntime();
    m.enableLiveRuntime();
    await vi.waitFor(() => expect(m.snapshot().loader.loaded).toBe(2));
    m.setMusicState('service');
    m.startMusic();
    expect(sources.length).toBeGreaterThan(beforeRe);
    m.setMusicState('festival');
    await vi.waitFor(() => expect(m.snapshot().loader.loaded).toBe(3));
    m.disposeLiveRuntime();
  });
});
