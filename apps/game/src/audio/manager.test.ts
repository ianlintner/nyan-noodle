import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from './manager';
import type { AudioBufferLike, AudioContextLike, AudioNodeLike } from './synth';
import { DEFAULT_AUDIO_SETTINGS } from './settings';

function makeParam(initial: number) {
  const p = {
    value: initial,
    setValueAtTime: vi.fn((v: number, _when: number) => (p.value = v)),
    linearRampToValueAtTime: vi.fn((v: number, _when: number) => (p.value = v)),
    cancelScheduledValues: vi.fn((_when: number) => undefined),
  };
  return p;
}
function makeGain() {
  const connections: AudioNodeLike[] = [];
  return {
    gain: makeParam(1),
    connections,
    connect: (n: AudioNodeLike) => connections.push(n),
    disconnect: () => (connections.length = 0),
  };
}
function makeOsc() {
  const connections: AudioNodeLike[] = [];
  const started: number[] = [];
  const stopped: number[] = [];
  return {
    type: 'sine' as OscillatorType,
    frequency: makeParam(0),
    started,
    stopped,
    connections,
    onended: null as null | (() => void),
    connect: (n: AudioNodeLike) => connections.push(n),
    disconnect: () => (connections.length = 0),
    start: (w = 0) => started.push(w),
    stop: (w = 0) => stopped.push(w),
  };
}
function makeSrc() {
  const src = {
    buffer: null as AudioBufferLike | null,
    loop: false,
    started: 0,
    stopped: 0,
    connect() {},
    disconnect() {},
    start: (w = 0) => (src.started = w),
    stop: (w = 0) => (src.stopped = w),
  };
  return src;
}
type FakeGain = ReturnType<typeof makeGain>;
function rig(capable?: boolean) {
  const gains: FakeGain[] = [];
  const oscillators: ReturnType<typeof makeOsc>[] = [];
  const sources: ReturnType<typeof makeSrc>[] = [];
  const add = <T>(arr: T[], x: T) => {
    arr.push(x);
    return x;
  };
  const ctx: AudioContextLike = {
    currentTime: 10,
    sampleRate: 44100,
    destination: { connect() {}, disconnect() {} },
    createGain: () => add(gains, makeGain()),
    createOscillator: () => add(oscillators, makeOsc()),
    createBufferSource: () => add(sources, makeSrc()),
    createBuffer: (_c, length, rate) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: vi.fn(async () => undefined),
  };
  if (capable) {
    Object.assign(ctx, {
      createDynamicsCompressor: () =>
        Object.assign(makeGain(), { threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} }),
    });
  }
  const clock = { ms: 0 };
  const manager = new AudioManager(() => ctx, capable === undefined ? undefined : () => clock.ms);
  return { ctx, gains, oscillators, sources, clock, manager };
}
async function unlockedRig(capable?: boolean, optIn = false) {
  const r = rig(capable);
  if (optIn) r.manager.enableLiveRuntime();
  await r.manager.unlock();
  return r;
}

describe('AudioManager', () => {
  it('does not create a context before a user gesture', async () => {
    const factory = vi.fn(() => rig().ctx);
    const manager = new AudioManager(factory);
    expect(manager.unlocked).toBe(false);
    expect(manager.snapshot().settings).toEqual(DEFAULT_AUDIO_SETTINGS);
    manager.play('click'); // no-op before unlock
    expect(factory).not.toHaveBeenCalled();
    await manager.unlock();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(manager.unlocked).toBe(true);
    await manager.unlock(); // idempotent
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('applies master/music/sfx and mute to the bus gains', async () => {
    const { manager, gains } = await unlockedRig();
    const [master, music, sfx] = gains;
    manager.configure({ master: 0.5, music: 0.4, sfx: 0.8, muted: false });
    expect(manager.effectiveGain('music')).toBeCloseTo(0.2);
    expect(manager.effectiveGain('sfx')).toBeCloseTo(0.4);
    expect(master!.gain.value).toBe(1);
    expect(music!.gain.value).toBeCloseTo(0.2);
    expect(sfx!.gain.value).toBeCloseTo(0.4);
    manager.setMuted(true);
    expect(manager.effectiveGain('music')).toBe(0);
    expect(master!.gain.value).toBe(0);
    expect(manager.toggleMute()).toBe(false);
    expect(master!.gain.value).toBe(1);
    manager.setVolume('sfx', 2);
    expect(manager.state.sfx).toBe(1);
    expect(manager.effectiveGain('sfx')).toBeCloseTo(0.5);
  });

  it('schedules music loops and SFX only after unlock', async () => {
    const { manager, oscillators, sources } = rig();
    manager.startMusic();
    expect(oscillators).toHaveLength(0);
    await manager.unlock();
    manager.setMusicMode('service');
    manager.startMusic();
    expect(manager.snapshot()).toMatchObject({ mode: 'service', musicWanted: true });
    expect(oscillators.length).toBeGreaterThan(0);
    expect(sources.length).toBeGreaterThan(0);
    const before = oscillators.length;
    manager.stopMusic();
    manager.play('coins');
    expect(oscillators.length).toBeGreaterThan(before);
    manager.setMuted(true);
    const mutedCount = oscillators.length;
    manager.play('click');
    expect(oscillators).toHaveLength(mutedCount);
    manager.stopMusic();
  });

  it('stopping music silences sources already scheduled ahead', async () => {
    const { manager, oscillators, sources } = await unlockedRig();
    manager.setMusicMode('service');
    manager.startMusic();
    expect(sources.length).toBeGreaterThan(0);
    const scheduled = [...oscillators, ...sources];
    const stoppedAt = (s: (typeof scheduled)[number]) =>
      Array.isArray(s.stopped) ? s.stopped.includes(10) : s.stopped === 10;
    expect(scheduled.every((s) => !stoppedAt(s))).toBe(true);
    manager.stopMusic();
    expect(scheduled.every(stoppedAt)).toBe(true);
  });

  it('sweeps pitch across the audible duration of an effect', async () => {
    const { manager, oscillators } = await unlockedRig();
    manager.play('sizzle');
    const osc = oscillators[0]!;
    expect(osc.frequency.setValueAtTime).toHaveBeenCalledWith(2600, 10);
    expect(osc.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
      900,
      expect.closeTo(10 + 0.35 * 0.9, 5),
    );
  });

  it('keeps first-tap music and click available synchronously before classic resume', async () => {
    const { manager, oscillators, sources } = rig();
    const unlock = manager.unlock();
    manager.startMusic();
    manager.play('click');
    expect(sources).toHaveLength(1);
    expect(oscillators.at(-1)!.frequency.value).toBe(980);
    await unlock;
    expect(sources).toHaveLength(1);
    manager.stopMusic();
  });

  it('forgets finished cues even when a legacy source sends no ended event', async () => {
    const { manager, ctx, oscillators, gains } = await unlockedRig();
    manager.play('coins');
    expect(manager.snapshot().activeCues).toBe(1);
    const old = [...oscillators, ...gains.slice(3)];
    Object.assign(ctx, { currentTime: 11 });
    manager.play('click');
    expect(old.every((node) => node.connections.length === 0)).toBe(true);
    expect(manager.snapshot().activeCues).toBe(1);
    oscillators.at(-1)!.onended!();
    await Promise.resolve();
    expect(manager.snapshot().activeCues).toBe(0);
  });

  it('retries a rejected classic resume without replacing the first graph', async () => {
    const { ctx, gains, sources, manager } = rig();
    vi.mocked(ctx.resume).mockRejectedValueOnce(new Error('suspended'));
    await manager.unlock();
    manager.startMusic();
    await manager.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(sources).toHaveLength(1);
    expect(gains.filter((g) => g.connections.includes(ctx.destination))).toHaveLength(1);
    manager.stopMusic();
  });

  it('keeps working when WebAudio is unavailable', async () => {
    const manager = new AudioManager(() => {
      throw new Error('no device');
    });
    await expect(manager.unlock()).resolves.toBeUndefined();
    expect(manager.unlocked).toBe(false);
    manager.play('meow');
  });
});

describe('voice limits only after opt-in', () => {
  it.each([true, false])('bounds bursts on fallback route (compressor=%s)', async (capable) => {
    const { manager, oscillators, clock } = await unlockedRig(capable);
    for (let i = 0; i < 14; i++) manager.play('coins');
    expect(oscillators).toHaveLength(28);
    manager.enableLiveRuntime();
    expect(oscillators.every((o) => !o.connections.length)).toBe(true);
    for (const ms of [0, 119, 120]) {
      clock.ms = ms;
      manager.play('coins');
    }
    expect(oscillators).toHaveLength(32);
    expect(oscillators[30]!.started[0]! - oscillators[28]!.started[0]!).toBeCloseTo(0.12);
    expect(manager.snapshot()).toMatchObject({
      activeCues: 2,
      activeVoices: 2,
      voiceCounts: { sfx: 2, voice: 0 },
    });
    manager.disposeLiveRuntime();
    expect(oscillators.every((o) => !o.connections.length)).toBe(true);
    manager.play('coins');
    manager.play('coins');
    expect(oscillators).toHaveLength(36);
    manager.enableLiveRuntime();
    manager.play('coins');
    await Promise.resolve();
    expect(oscillators).toHaveLength(38);
    expect(manager.snapshot().activeCues).toBe(1);
  });

  it('does not keep a thirteenth cue when classic opts in mid-build on a shared bus', async () => {
    const { manager, clock, ctx, oscillators } = await unlockedRig(false);
    const make = ctx.createOscillator;
    vi.spyOn(ctx, 'createOscillator').mockImplementationOnce(() => {
      manager.enableLiveRuntime();
      return make();
    });
    const stale = manager.play('meow');
    for (let i = 0; i < 12; i++) {
      clock.ms += 35;
      manager.play('click');
    }
    expect(oscillators.filter((o) => o.connections.length)).toHaveLength(12);
    expect(stale).toBe(false);
    expect(oscillators[0]!.connections).toHaveLength(0);
  });

  it('routes meow through voice and keeps muted requests out of the policy', async () => {
    const { manager, gains, oscillators } = await unlockedRig(true, true);
    manager.setMuted(true);
    manager.play('meow');
    expect(oscillators).toHaveLength(0);
    expect(manager.snapshot().activeCues).toBe(0);
    manager.setMuted(false);
    manager.play('meow');
    manager.play('servePerfect');
    const inputs = oscillators.map((o) => (o.connections[0] as FakeGain).connections[0]);
    expect(inputs[0]).toBe(gains[3]);
    for (const entry of inputs.slice(1)) expect(entry).toBe(gains[2]);
    expect(manager.snapshot().voiceCounts).toEqual({ sfx: 1, voice: 1 });
    expect(manager.play('servePerfect')).toBe(false);
    expect(manager.play('meow')).toBe(false);
    expect(oscillators).toHaveLength(4);
  });

  it('expires missing ends by audio time, not elapsed suspension or real cooldown', async () => {
    const { manager, clock, ctx, oscillators } = await unlockedRig(true, true);
    manager.play('coins');
    clock.ms = 60000;
    manager.play('coins');
    expect(manager.snapshot().activeCues).toBe(2);
    expect(oscillators.every((o) => o.connections.length)).toBe(true);
    Object.assign(ctx, { currentTime: 10.19 });
    expect(manager.snapshot().activeCues).toBe(2);
    Object.assign(ctx, { currentTime: 10.21 });
    expect(manager.snapshot().activeCues).toBe(1);
    expect(oscillators[2]!.started[0]).toBeCloseTo(10.12);
    Object.assign(ctx, { currentTime: 10.33 });
    expect(manager.snapshot().activeCues).toBe(0);
    expect(oscillators.every((o) => !o.connections.length)).toBe(true);
  });
});

it('ducks only for admitted live perfect and meow, not refusal, mute or classic cue', async () => {
  const { manager, gains, clock } = await unlockedRig(true);
  expect(manager.play('servePerfect')).toBe(true);
  manager.enableLiveRuntime();
  const music = gains.at(-2)!.gain.linearRampToValueAtTime;
  const ambience = gains.at(-1)!.gain.linearRampToValueAtTime;
  expect(manager.play('serveOk')).toBe(true);
  manager.setMuted(true);
  expect(manager.play('meow')).toBe(false);
  manager.setMuted(false);
  expect(music).not.toHaveBeenCalled();
  expect(ambience).not.toHaveBeenCalled();
  expect(manager.play('servePerfect')).toBe(true);
  expect(music).toHaveBeenCalledWith(0.58, 10.035);
  expect(ambience).not.toHaveBeenCalled();
  expect(manager.play('meow')).toBe(true);
  expect(ambience).toHaveBeenCalledWith(0.82, 10.035);
  music.mockClear();
  ambience.mockClear();
  clock.ms = 34;
  expect(manager.play('servePerfect')).toBe(false);
  expect(manager.play('meow')).toBe(false);
  expect(music).not.toHaveBeenCalled();
  expect(ambience).not.toHaveBeenCalled();
  manager.disposeLiveRuntime();
});

it('ducks music and ambience on classic fallback graph and rescales on volume', async () => {
  const { manager, gains, ctx } = await unlockedRig(false, true);
  expect(manager.isLiveGraphRunning).toBe(false);
  expect(manager.snapshot().buses).toBeNull();
  manager.configure({ master: 0.5, music: 0.8, sfx: 0.8, muted: false }); // scale = 0.4
  const music = gains[1]!.gain;
  const ambience = gains[3]!.gain;
  const ramp = (g: typeof music, v: number, t: number) =>
    expect(g.linearRampToValueAtTime).toHaveBeenCalledWith(expect.closeTo(v, 6), t);
  expect(manager.play('servePerfect')).toBe(true);
  ramp(music, 0.4 * 0.58, 10.035);
  expect(manager.play('meow')).toBe(true);
  ramp(ambience, 0.4 * 0.85 * 0.82, 10.035);
  Object.assign(ctx, { currentTime: 10.2 });
  manager.setPaused(true);
  ramp(music, 0.4 * 0.38, 10.235);
  ramp(ambience, 0.4 * 0.85 * 0.25, 10.235);
  manager.setVolume('music', 0.5); // scale = 0.25 -> preserves active pause duck
  ramp(music, 0.25 * 0.38, 10.235);
  manager.disposeLiveRuntime();
  expect(music.setValueAtTime).toHaveBeenLastCalledWith(expect.closeTo(0.25, 6), 10.2);
});

it('cancels a stolen queued meow ambience duck while keeping un-stolen ones', async () => {
  const run = async (steal: boolean) => {
    const { manager, gains, clock, ctx } = await unlockedRig(true, true);
    const amb = gains.at(-1)!.gain;
    expect(manager.play('meow')).toBe(true); // onset 10.0
    clock.ms = 1200; // audio still at 10.0 -> queued at 11.2
    expect(manager.play('meow')).toBe(true);
    amb.linearRampToValueAtTime.mockClear();
    if (steal) {
      Object.assign(ctx, { currentTime: 10.2 });
      for (let i = 0; i < 12; i++) {
        clock.ms += 50;
        manager.play('click');
      }
    }
    const cancelled = amb.cancelScheduledValues.mock.calls.some(
      ([t]: [number]) => Math.abs(t - 10.2) < 1e-6,
    );
    const futureRamp = amb.linearRampToValueAtTime.mock.calls.some(
      ([, t]: [number, number]) => t > 11,
    );
    return { cancelled, futureRamp };
  };
  expect(await run(true)).toEqual({ cancelled: true, futureRamp: false });
  expect((await run(false)).cancelled).toBe(false);
});

it('loads live fixture only after unlock and aborts on dispose', async () => {
  const { ctx, oscillators, sources } = rig(true);
  const b = { duration: 0.2, getChannelData: () => new Float32Array(1) };
  Object.assign(ctx, { decodeAudioData: vi.fn(async () => b) });
  const w = 'assets/audio/__fixture__/probe.webm';
  const m = 'assets/audio/__fixture__/probe.m4a';
  const manifest = [
    { id: 'coins', phase: 0 as const, webm: w, m4a: m, startSeconds: 0, durationSeconds: 0.05 },
  ];
  const fetch = vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 }));
  const opts = { baseUrl: '/nyan-noodle/', fetch, manifest };
  const manager = new AudioManager(() => ctx, undefined, undefined, opts);
  manager.enableLiveRuntime();
  expect(fetch).not.toHaveBeenCalled();
  await manager.unlock();
  await vi.waitFor(() => expect(manager.snapshot().loader.loaded).toBe(1));
  expect(manager.play('coins')).toBe(true);
  expect([sources.length, oscillators.length]).toEqual([1, 0]);
  manager.disposeLiveRuntime();
  expect(manager.snapshot().loader).toMatchObject({ pending: 0, loaded: 0, synthFallbacks: 0 });
});
