import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMusicRuntime, modeForState } from './musicRuntime';
import type { AmbienceLookup, StemLookup } from './musicRuntime';
import { AudioManager } from './manager';
import type { AudioBufferLike, AudioContextLike } from './synth';

function rig(capable = true) {
  let time = 0;
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const param = () => {
    const p = {
      value: 1,
      setValueAtTime: vi.fn((v: number) => (p.value = v)),
      linearRampToValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    };
    return p;
  };
  const gain = () => ({ ...node(), gain: param() });
  const source = () => ({
    ...node(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as null | (() => void),
    loop: false,
    buffer: null as AudioBufferLike | null,
  });
  const add = <T>(a: T[], x: T) => {
    a.push(x);
    return x;
  };
  const gains: ReturnType<typeof gain>[] = [];
  const sources: ReturnType<typeof source>[] = [];
  const notes: Array<
    ReturnType<typeof source> & { type: OscillatorType; frequency: ReturnType<typeof param> }
  > = [];
  const ctx: AudioContextLike = {
    currentTime: 0,
    sampleRate: 100,
    destination: node(),
    resume: async () => undefined,
    createGain: () => add(gains, gain()),
    createBufferSource: () => add(sources, source()),
    createOscillator: () => add(notes, { ...source(), type: 'sine' as const, frequency: param() }),
    createBuffer: (_, n, rate) => ({
      duration: n / rate,
      getChannelData: () => new Float32Array(n),
    }),
  };
  if (capable) {
    const keys = ['threshold', 'knee', 'ratio', 'attack', 'release'];
    const comp = () => Object.assign(gain(), Object.fromEntries(keys.map((k) => [k, param()])));
    Object.assign(ctx, { createDynamicsCompressor: comp });
  }
  const tick = (s: number) => {
    time = s;
    Object.assign(ctx, { currentTime: time });
  };
  const jobs = new Set<() => void>();
  const timer = {
    every(ms: number, cb: () => void) {
      expect(ms).toBe(100);
      jobs.add(cb);
      return () => void jobs.delete(cb);
    },
  };
  const manager = new AudioManager(
    () => ctx,
    () => time * 1000,
    timer,
  );
  const pump = (t: number) => {
    tick(t);
    jobs.forEach((job) => job());
  };
  const live = () => sources.filter((s) => !s.disconnect.mock.calls.length);
  const mk = (lookup: StemLookup, ambienceLookup?: AmbienceLookup) =>
    createMusicRuntime({
      ctx,
      timer,
      lookup,
      ambienceLookup,
      buses: { music: ctx.createGain(), ambience: ambienceLookup ? ctx.createGain() : undefined },
    });
  const check = (first: number) => {
    expect(live()).toHaveLength(1);
    expect(notes.find((o) => !o.disconnect.mock.calls.length)?.frequency.value).toBe(first);
    expect(vi.getTimerCount()).toBe(1);
    expect(jobs.size).toBeLessThanOrEqual(1);
    expect(manager.snapshot().timerCount).toBe(jobs.size + 1);
  };
  const ramp = (s: ReturnType<typeof source>, v: number, t: number) =>
    expect(
      (s.connect.mock.calls[0]![0] as ReturnType<typeof gain>).gain.linearRampToValueAtTime,
    ).toHaveBeenCalledWith(expect.closeTo(v, 6), expect.closeTo(t, 6));
  const buf = (len = 500) => ctx.createBuffer(1, len, 100);
  return { ctx, manager, notes, sources, gains, jobs, pump, tick, live, check, mk, ramp, buf };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('one fallback owner', () => {
  it('keeps the classic path unclocked and silent before its first start', async () => {
    const { manager, jobs, sources, check } = rig();
    manager.setMusicState('service');
    manager.setHeat(100);
    manager.setPaused(true);
    await manager.unlock();
    expect(sources).toHaveLength(0);
    manager.startMusic();
    check(220);
    expect(jobs.size).toBe(0);
    manager.stopMusic();
  });

  it.each([true, false])('defers classic writes until teardown (comp=%s)', async (capable) => {
    const { manager, check, jobs, pump, sources } = rig(capable);
    manager.enableLiveRuntime();
    manager.setMusicState('service');
    manager.setHeat(82);
    manager.startMusic();
    expect(vi.getTimerCount() + jobs.size).toBe(0);
    await manager.unlock();
    check(261.63);
    expect(manager.snapshot()).toMatchObject({ desiredState: 'service', heatTier: 3 });
    expect(manager.snapshot().timerCount).toBe(2);
    await manager.unlock();
    manager.setMusicMode('service');
    manager.setMusicMode('prep');
    manager.setHeat(19);
    manager.setPaused(true);
    manager.setPaused(false);
    pump(240 / 88);
    check(261.63);
    expect(sources).toHaveLength(1);
    const [stale] = jobs;
    manager.disposeLiveRuntime();
    manager.disposeLiveRuntime();
    stale!();
    check(220);
    expect(jobs.size).toBe(0);
    expect(sources).toHaveLength(2);
    manager.stopMusic();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('changes only on the due pump, not on lookahead or each subsequent bar', async () => {
    const { manager, check, jobs, pump, sources } = rig();
    manager.enableLiveRuntime();
    await manager.unlock();
    manager.startMusic();
    manager.setMusicState('title');
    check(220);
    const bar = 240 / 74;
    manager.setMusicState('lastCall');
    pump(bar - 0.3);
    check(220);
    manager.setMusicState('festival');
    pump(bar - 0.001);
    check(220);
    pump(bar + 0.02);
    check(261.63);
    pump(bar + 240 / 88);
    check(261.63);
    expect(sources).toHaveLength(2);
    manager.stopMusic();
    manager.setMusicState('closing');
    manager.setMusicMode('service');
    expect(vi.getTimerCount() + jobs.size).toBe(0);
    manager.startMusic();
    check(220);
    manager.stopMusic();
    manager.disposeLiveRuntime();
    expect(vi.getTimerCount() + jobs.size).toBe(0);
    manager.startMusic();
    check(261.63);
    manager.stopMusic();
  });

  it('does not let the 500ms timer replay stale loops if it wakes before the clock', async () => {
    const { manager, pump, tick, check, sources, notes } = rig();
    manager.enableLiveRuntime();
    manager.setMusicState('service');
    manager.startMusic();
    await manager.unlock();
    const old = notes.slice();
    tick(60);
    vi.advanceTimersByTime(500);
    expect(sources).toHaveLength(1);
    pump(60);
    check(261.63);
    expect(sources).toHaveLength(2);
    expect(old.every((n) => n.disconnect.mock.calls.length === 1)).toBe(true);
    pump(2);
    pump(2);
    check(261.63);
    expect(sources).toHaveLength(3);
    expect(sources.at(-1)!.start).toHaveBeenCalledWith(2.08);
    manager.stopMusic();
    manager.disposeLiveRuntime();
  });
});

it('uses only the two existing fallback modes for the seven states', () => {
  for (const s of ['title', 'morning', 'closing', 'evening'] as const)
    expect(modeForState(s)).toBe('prep');
  for (const s of ['service', 'lastCall', 'festival'] as const)
    expect(modeForState(s)).toBe('service');
});

it('hands off from synth to decoded slices with 30ms equal-power overlap and back', () => {
  const { ctx, pump, jobs, sources, gains, live, mk, ramp, buf } = rig();
  const buffer = buf();
  const slice = { buffer, startSeconds: 0.4, durationSeconds: 4 };
  const lookup = vi.fn<StemLookup>((id) =>
    id === 'music/service/base' || id === 'music/service/lead' ? slice : null,
  );
  const runtime = mk(lookup);
  const intent = { state: 'title' as const, heat: 0, paused: false };
  runtime.sync(true, 'service', intent);
  expect(runtime.snapshot()).toMatchObject({ playingMode: 'prep', timerCount: 2 });
  const at = 240 / 74;
  runtime.sync(true, 'prep', { ...intent, state: 'service' });
  pump(at - 0.25);
  pump(at - 0.25);
  expect(lookup.mock.calls.map(([id]) => id)).toEqual([
    'music/title/base',
    ...['base', 'percussion', 'arpeggio', 'lead'].map((s) => `music/service/${s}`),
  ]);
  expect(lookup.mock.calls[1]![1]).toMatchObject({ state: 'service', barIndex: 0, atSeconds: at });
  const [synth, base, lead] = sources;
  expect(sources).toHaveLength(3);
  for (const s of [base!, lead!]) {
    expect(s.buffer).toBe(buffer);
    expect(s.start).toHaveBeenCalledExactlyOnceWith(at, 0.4, 240 / 88 + 0.03);
  }
  ramp(base!, Math.SQRT1_2, at + 0.015);
  pump(at + 0.01);
  expect(synth!.disconnect).not.toHaveBeenCalled();
  pump(at + 0.03);
  expect(synth!.disconnect).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  expect(jobs.size).toBe(1);
  const leadTrack = gains.at(-2)!.gain;
  runtime.sync(true, 'prep', { state: 'service', heat: 80, paused: false });
  expect(leadTrack.setTargetAtTime).toHaveBeenCalledWith(1, ctx.currentTime, 0.35);
  expect(live()).toHaveLength(2);
  runtime.sync(true, 'prep', { ...intent, state: 'evening' });
  const end = at + 240 / 88;
  pump(end - 0.1); // prewarms fallback synth at exact `end` behind muted gate
  expect(vi.getTimerCount()).toBe(1);
  expect(sources[3]!.start).toHaveBeenCalledWith(end);
  ramp(base!, Math.SQRT1_2, end + 0.015);
  lead!.onended!();
  pump(end + 0.01); // base stays alive during 30ms fade-out
  expect(base!.disconnect).not.toHaveBeenCalled();
  pump(end + 0.03);
  expect(live()).toHaveLength(1);
  expect(lead!.disconnect).toHaveBeenCalledOnce();
  expect(base!.disconnect).toHaveBeenCalledOnce();
  expect(runtime.snapshot().playingMode).toBe('prep');
  runtime.dispose();
  runtime.dispose();
  expect(jobs.size + vi.getTimerCount() + live().length).toBe(0);
});

it('cancels current and lookahead slices on late and backward pumps and on disposal', () => {
  const { sources, pump, live, jobs, mk, buf } = rig();
  const buffer = buf();
  const runtime = mk(() => ({ buffer, startSeconds: 0, durationSeconds: 2.5 }));
  runtime.sync(true, 'prep', { state: 'festival', heat: 0, paused: false });
  pump(2.2);
  expect(live()).toHaveLength(2);
  pump(62.2);
  pump(62.2);
  expect(live()).toHaveLength(1);
  pump(1);
  expect(live()).toHaveLength(1);
  expect(sources.map((s) => s.start.mock.calls[0])).toEqual(
    [0, 2.5, 62.2, 1].map((t) => [t, 0, 2.5]),
  );
  expect(vi.getTimerCount()).toBe(0);
  runtime.dispose();
  pump(200);
  for (const s of sources) {
    expect(s.stop).toHaveBeenCalledOnce();
    expect(s.disconnect).toHaveBeenCalledOnce();
  }
  expect(live().length + jobs.size).toBe(0);
});

it('never starts an entire missed fallback bar or stale synth loop across gaps', async () => {
  const { manager, pump, tick, sources, check } = rig();
  manager.enableLiveRuntime();
  manager.setMusicState('title');
  manager.startMusic();
  await manager.unlock();
  const start = 240 / 74;
  manager.setMusicState('festival');
  pump(start - 0.2);
  manager.setMusicState('closing');
  pump(start + 2.5);
  check(220);
  expect(sources).toHaveLength(2);
  manager.setMusicState('service');
  pump(start + 2.5 + 240 / 74);
  const before = sources.length;
  tick(90);
  vi.advanceTimersByTime(500);
  expect(sources).toHaveLength(before);
  pump(90);
  expect(sources).toHaveLength(before + 1);
  manager.stopMusic();
  manager.disposeLiveRuntime();
});

it.each([true, false])('acquires no timer or slice on teardown in lookup (hit=%s)', (hit) => {
  const { jobs, live, mk, buf } = rig();
  const buffer = buf();
  const runtime = mk(() => {
    runtime.dispose();
    return hit ? { buffer, startSeconds: 0, durationSeconds: 3.5 } : null;
  });
  runtime.sync(true, 'prep', { state: 'title', heat: 0, paused: false });
  expect(vi.getTimerCount() + jobs.size + live().length).toBe(0);
});

it('keeps a service fade on one shared gain across an already scheduled bar', () => {
  const { pump, sources, gains, mk, buf } = rig();
  const buffer = buf();
  const runtime = mk(() => ({ buffer, startSeconds: 0, durationSeconds: 4 }));
  const start = (heat: number) =>
    runtime.sync(true, 'prep', { state: 'service', heat, paused: false });
  start(0);
  const lead = gains.at(-2)!;
  const at = 240 / 88;
  pump(at - 0.1);
  start(85);
  const fadeGain = sources[7]!.connect.mock.calls[0]![0] as { connect: ReturnType<typeof vi.fn> };
  expect(fadeGain.connect.mock.calls[0]![0]).toBe(lead);
  expect(lead.gain.setTargetAtTime).toHaveBeenCalledExactlyOnceWith(1, at - 0.1, 0.35);
  pump(at + 0.03);
  expect(lead.disconnect).not.toHaveBeenCalled();
  runtime.dispose();
  expect(lead.disconnect).toHaveBeenCalledOnce();
});

it('rejects partial slices, advances multi-bar lookups and crossfades ambience smoothly', () => {
  const { sources, pump, live, mk, ramp, buf } = rig();
  const short = buf(100); // 1.0s
  const multi = buf(762); // 3 * 2.5s + 0.12s
  const full = buf(300); // 3.0s
  const rtBad = mk(() => ({ buffer: short, startSeconds: 0.75, durationSeconds: 4 }));
  rtBad.sync(true, 'prep', { state: 'service', heat: 0, paused: false });
  expect(rtBad.snapshot().playingMode).toBe('service'); // partial base keeps fallback audible
  rtBad.dispose();

  const map = {
    'music/festival/base': { buffer: multi, startSeconds: 0, durationSeconds: 7.62 },
    'music/service/base': { buffer: full, startSeconds: 0, durationSeconds: 3 },
    'music/service/percussion': { buffer: short, startSeconds: 0.75, durationSeconds: 4 },
  } as Record<string, { buffer: AudioBufferLike; startSeconds: number; durationSeconds: number }>;
  const rt = mk(
    (id) => map[id] ?? null,
    (id) =>
      id === 'short'
        ? { buffer: short, startSeconds: 0.6, durationSeconds: 2.5 }
        : { buffer: full, startSeconds: 0, durationSeconds: 2.5 },
  );
  const baseStart = sources.length;
  const okAmb = { id: 'ok', loopSeconds: 2.5, overlapSeconds: 0.5 };
  rt.sync(true, 'prep', { state: 'festival', heat: 0, paused: false, ambience: okAmb });
  for (const t of [1.7, 2.25, 2.55, 4.75, 5.05, 7.25, 7.55]) pump(t);
  const slice = sources.slice(baseStart);
  const music = slice.filter((s) => s.buffer === multi);
  expect(music.map((s) => s.start.mock.calls[0])).toEqual(
    [0, 2.5, 5, 7.5].map((t, i) => [t, (i % 3) * 2.5, 2.53]),
  );
  ramp(music[1]!, Math.SQRT1_2, 2.515);
  const ambStarts = slice.filter((s) => s.buffer === full);
  expect(ambStarts.length).toBeGreaterThanOrEqual(4);
  ramp(ambStarts[1]!, Math.SQRT1_2, 2.25);
  const badAmb = { id: 'short', loopSeconds: 2.5 };
  rt.sync(true, 'prep', { state: 'service', heat: 40, paused: false, ambience: badAmb });
  pump(9.8);
  expect(sources.some((s) => s.buffer === short)).toBe(false);
  rt.dispose();
  expect(live()).toHaveLength(0);
});
