import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMusicRuntime, modeForState } from './musicRuntime';
import type { AmbienceLookup, StemLookup } from './musicRuntime';
import { AudioManager } from './manager';
import type { AudioBufferLike, AudioContextLike } from './synth';
import type { MusicState } from './scheduler';

function rig(capable = true) {
  let time = 0;
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const push = <T>(a: T[], x: T) => (a.push(x), x);
  const param = () => {
    const ev: Array<[boolean, number, number]> = [];
    const p = {
      value: 1,
      setTargetAtTime: vi.fn(),
      setValueAtTime: vi.fn((v: number, t: number) => ((p.value = v), ev.push([false, t, v]))),
      linearRampToValueAtTime: vi.fn((v: number, t: number) => ev.push([true, t, v])),
      cancelScheduledValues: vi.fn((t: number) => ev.splice(ev.findIndex((e) => e[1] >= t) >>> 0)),
      at(t: number) {
        let [lv, lt, cur] = [0, 0, 1];
        for (const [r, et, v] of ev) {
          if (et > t) return r && et > lt ? lv + ((v - lv) * (t - lt)) / (et - lt) : cur;
          [cur, lv, lt] = [v, v, et];
        }
        return cur;
      },
    };
    return p;
  };
  const gain = () => ({ ...node(), gain: param() });
  const base = () => ({ start: vi.fn(), stop: vi.fn(), onended: null as null | (() => void) });
  const src = () => ({ ...node(), ...base(), loop: false, buffer: null as AudioBufferLike | null });
  type G = ReturnType<typeof gain>;
  type S = ReturnType<typeof src>;
  const gains: G[] = [];
  const sources: S[] = [];
  const notes: Array<S & { type: OscillatorType; frequency: ReturnType<typeof param> }> = [];
  const ctx: AudioContextLike = {
    currentTime: 0,
    sampleRate: 100,
    destination: node(),
    resume: async () => undefined,
    createGain: () => push(gains, gain()),
    createBufferSource: () => push(sources, src()),
    createOscillator: () => push(notes, { ...src(), type: 'sine' as const, frequency: param() }),
    createBuffer: (_, n, r) => ({ duration: n / r, getChannelData: () => new Float32Array(n) }),
  };
  if (capable) {
    const keys = ['threshold', 'knee', 'ratio', 'attack', 'release'];
    const comp = () => Object.assign(gain(), Object.fromEntries(keys.map((k) => [k, param()])));
    Object.assign(ctx, { createDynamicsCompressor: comp });
  }
  const tick = (s: number) => Object.assign(ctx, { currentTime: (time = s) });
  const jobs = new Set<() => void>();
  const every = (m: number, cb: () => void) => (
    expect(m).toBe(100),
    jobs.add(cb),
    () => void jobs.delete(cb)
  );
  const timer = { every };
  const ms = () => time * 1000;
  const manager = new AudioManager(() => ctx, ms, timer);
  const pump = (t: number) => (tick(t), jobs.forEach((job) => job()));
  const live = () => sources.filter((s) => !s.disconnect.mock.calls.length);
  const mk = (lookup: StemLookup, ambienceLookup?: AmbienceLookup) => {
    const ambience = ambienceLookup ? ctx.createGain() : undefined;
    const buses = { music: ctx.createGain(), ambience };
    return createMusicRuntime({ ctx, timer, lookup, ambienceLookup, buses });
  };
  const check = (first: number) => {
    expect(live()).toHaveLength(1);
    expect(notes.find((o) => !o.disconnect.mock.calls.length)?.frequency.value).toBe(first);
    expect(vi.getTimerCount()).toBe(1);
    expect(jobs.size).toBeLessThanOrEqual(1);
    expect(manager.snapshot().timerCount).toBe(jobs.size + 1);
  };
  const gainOf = (s: S) => (s.connect.mock.calls[0]![0] as G).gain;
  const c = (n: number) => expect.closeTo(n, 6);
  const ramp = (s: S, v: number, t: number) =>
    expect(gainOf(s).linearRampToValueAtTime).toHaveBeenCalledWith(c(v), c(t));
  const buf = (len = 500) => ctx.createBuffer(1, len, 100);
  const api = { ctx, manager, notes, sources, gains, jobs, pump, tick, live, check, mk, ramp };
  return { ...api, gainOf, buf };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('keeps classic unclocked and silent before start', async () => {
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
it.each([true, false])('defers classic writes until teardown (%s)', async (capable: boolean) => {
  const { manager, check, jobs, pump, sources } = rig(capable);
  manager.enableLiveRuntime();
  manager.setMusicState('service');
  manager.setHeat(82);
  manager.startMusic();
  expect(vi.getTimerCount() + jobs.size).toBe(0);
  await manager.unlock();
  check(261.63);
  expect(manager.snapshot()).toMatchObject({ desiredState: 'service', heatTier: 3, timerCount: 2 });
  await manager.unlock();
  (['service', 'prep'] as const).forEach((m) => manager.setMusicMode(m));
  manager.setHeat(19);
  [true, false].forEach((p) => manager.setPaused(p));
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
it('changes only on due pump, not lookahead or subsequent bars', async () => {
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
  const again = (freq: number) => {
    expect(vi.getTimerCount() + jobs.size).toBe(0);
    manager.startMusic();
    check(freq);
    manager.stopMusic();
  };
  again(220);
  manager.disposeLiveRuntime();
  again(261.63);
});
it('prevents 500ms timer replaying stale loops before clock pump', async () => {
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
it('uses only the two existing fallback modes for the seven states', () => {
  const m = (xs: MusicState[]) => xs.map(modeForState);
  expect(m(['title', 'morning', 'closing', 'evening'])).toEqual(['prep', 'prep', 'prep', 'prep']);
  expect(m(['service', 'lastCall', 'festival'])).toEqual(['service', 'service', 'service']);
});
it('hands off from synth to decoded slices with 30ms equal-power overlap and back', () => {
  const { ctx, pump, jobs, sources, gains, live, mk, ramp, buf } = rig();
  const buffer = buf();
  const slice = { buffer, startSeconds: 0.4, durationSeconds: 4 };
  const ok = new Set(['music/service/base', 'music/service/lead']);
  const lookup = vi.fn<StemLookup>((id) => (ok.has(id) ? slice : null));
  const rt = mk(lookup);
  const go = (state: MusicState, heat = 0) =>
    rt.sync(true, state === 'title' ? 'service' : 'prep', { state, heat, paused: false });
  go('title');
  expect(rt.snapshot()).toMatchObject({ playingMode: 'prep', timerCount: 2 });
  const at = 240 / 74;
  go('service');
  pump(at - 0.25);
  pump(at - 0.25);
  const got = lookup.mock.calls.map(([id]) => id.replace('music/', ''));
  expect(got).toEqual([
    'title/base',
    'service/base',
    'service/percussion',
    'service/arpeggio',
    'service/lead',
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
  go('service', 80);
  expect(leadTrack.setTargetAtTime).toHaveBeenCalledWith(1, ctx.currentTime, 0.35);
  expect(live()).toHaveLength(2);
  go('evening');
  const end = at + 240 / 88;
  pump(end - 0.1);
  expect(vi.getTimerCount()).toBe(1);
  expect(sources[3]!.start).toHaveBeenCalledWith(end);
  ramp(base!, Math.SQRT1_2, end + 0.015);
  lead!.onended!();
  pump(end + 0.01);
  expect(base!.disconnect).not.toHaveBeenCalled();
  pump(end + 0.03);
  expect(live()).toHaveLength(1);
  expect([lead!.disconnect, base!.disconnect].map((f) => f.mock.calls.length)).toEqual([1, 1]);
  expect(rt.snapshot().playingMode).toBe('prep');
  rt.dispose();
  rt.dispose();
  expect(vi.getTimerCount() + jobs.size + live().length).toBe(0);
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
  expect(sources.every((s) => s.stop.mock.calls.length === 1)).toBe(true);
  expect(sources.every((s) => s.disconnect.mock.calls.length === 1)).toBe(true);
  expect(live().length + jobs.size).toBe(0);
});
it('never starts an entire missed fallback bar or stale synth loop across gaps', async () => {
  const { manager, pump, tick, sources, check } = rig();
  manager.enableLiveRuntime();
  manager.setMusicState('title');
  manager.startMusic();
  await manager.unlock();
  const s = 240 / 74;
  manager.setMusicState('festival');
  pump(s - 0.2);
  manager.setMusicState('closing');
  pump(s + 2.5);
  check(220);
  expect(sources).toHaveLength(2);
  manager.setMusicState('service');
  pump(s + 2.5 + 240 / 74);
  const n = sources.length;
  tick(90);
  vi.advanceTimersByTime(500);
  expect(sources).toHaveLength(n);
  pump(90);
  expect(sources).toHaveLength(n + 1);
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
  const [short, multi, full] = [buf(100), buf(762), buf(300)];
  const sl = (buffer: AudioBufferLike, s: number, d: number) => ({
    buffer,
    startSeconds: s,
    durationSeconds: d,
  });
  const rtBad = mk(() => sl(short, 0.75, 4));
  rtBad.sync(true, 'prep', { state: 'service', heat: 0, paused: false });
  expect(rtBad.snapshot().playingMode).toBe('service');
  rtBad.dispose();
  const map: Record<string, ReturnType<typeof sl>> = {
    'music/festival/base': sl(multi, 0, 7.62),
    'music/service/base': sl(full, 0, 3),
    'music/service/percussion': sl(short, 0.75, 4),
  };
  const rt = mk(
    (id) => map[id] ?? null,
    (id) => (id === 'short' ? sl(short, 0.6, 2.5) : sl(full, 0, 2.5)),
  );
  const baseStart = sources.length;
  const okAmb = { id: 'ok', loopSeconds: 2.5, overlapSeconds: 0.5 };
  rt.sync(true, 'prep', { state: 'festival', heat: 0, paused: false, ambience: okAmb });
  [1.7, 2.25, 2.55, 4.75, 5.05, 7.25, 7.55].forEach(pump);
  const played = sources.slice(baseStart);
  const music = played.filter((s) => s.buffer === multi);
  expect(music.map((s) => s.start.mock.calls[0])).toEqual(
    [0, 2.5, 5, 7.5].map((t, i) => [t, (i % 3) * 2.5, 2.53]),
  );
  ramp(music[1]!, Math.SQRT1_2, 2.515);
  const ambStarts = played.filter((s) => s.buffer === full);
  expect(ambStarts.length).toBeGreaterThanOrEqual(4);
  ramp(ambStarts[1]!, Math.SQRT1_2, 2.25);
  const badAmb = { id: 'short', loopSeconds: 2.5 };
  rt.sync(true, 'prep', { state: 'service', heat: 40, paused: false, ambience: badAmb });
  pump(9.8);
  expect(sources.some((s) => s.buffer === short)).toBe(false);
  rt.dispose();
  expect(live()).toHaveLength(0);
});
it('continues interrupted ambience crossfades without gain jumps', () => {
  const { sources, tick, mk, gainOf, buf } = rig();
  const b = buf(400);
  const ambSlice = () => ({ buffer: b, startSeconds: 0, durationSeconds: 2.5 });
  const rt = mk(() => null, ambSlice);
  const amb = () => sources.filter((s) => s.buffer === b);
  const set = (id: string | null, t: number) => {
    tick(t);
    const ambience = id ? { id, loopSeconds: 2.5, overlapSeconds: 0.5 } : null;
    rt.sync(true, 'prep', { state: 'festival', heat: 0, paused: false, ambience });
  };
  const sm = (i: number, t: number, falling = true) => {
    const g = gainOf(amb()[i]!);
    const [lo, mid, hi] = [g.at(t - 0.0002), g.at(t), g.at(t + 0.0002)];
    expect(hi).toBeLessThanOrEqual((falling ? lo : mid) + 1e-6);
    expect(Math.max(Math.abs(mid - lo), Math.abs(hi - mid))).toBeLessThan(0.02);
  };
  const z = (i: number, t: number) => expect(gainOf(amb()[i]!).at(t)).toBeCloseTo(0, 6);
  const run = (ids: Array<string | null>, ts: number[]) => ids.forEach((id, i) => set(id, ts[i]!));
  run(['a', 'b', 'c'], [0, 1, 1.22]);
  [true, false].forEach((f, i) => sm(i, 1.22, f));
  z(2, 1.22);
  set(null, 1.34);
  [true, true, false].forEach((f, i) => sm(i, 1.34, f));
  set('d', 1.44);
  [0, 1, 2].forEach((i) => sm(i, 1.44));
  z(3, 1.44);
  run([null, 'e', 'f'], [2, 3, 5.22]);
  sm(4, 5.22);
  z(5, 5.22);
  rt.dispose();
});
