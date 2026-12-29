import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMusicRuntime, modeForState, type StemLookup } from './musicRuntime';
import { AudioManager } from './manager';
import type { AudioBufferLike, AudioContextLike } from './synth';

function rig(capable = true) {
  let time = 0;
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  function param() {
    return {
      value: 1,
      setValueAtTime(value: number) {
        this.value = value;
      },
      linearRampToValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    };
  }
  const gain = () => ({ ...node(), gain: param() });
  const source = () => ({
    ...node(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as null | (() => void),
    loop: false,
    buffer: null as AudioBufferLike | null,
  });
  const gains: ReturnType<typeof gain>[] = [];
  const sources: ReturnType<typeof source>[] = [];
  const notes: Array<ReturnType<typeof source> & { frequency: ReturnType<typeof param> }> = [];
  const ctx: AudioContextLike = {
    currentTime: 0,
    sampleRate: 100,
    destination: node(),
    resume: async () => undefined,
    createGain() {
      const g = gain();
      gains.push(g);
      return g;
    },
    createBufferSource() {
      const s = source();
      sources.push(s);
      return s;
    },
    createOscillator() {
      const osc = { ...source(), type: 'sine' as const, frequency: param() };
      notes.push(osc);
      return osc;
    },
    createBuffer: (_, length, rate) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
  };
  if (capable)
    Object.assign(ctx, {
      createDynamicsCompressor: () => ({
        ...gain(),
        threshold: param(),
        knee: param(),
        ratio: param(),
        attack: param(),
        release: param(),
      }),
    });
  const tick = (seconds: number) => {
    time = seconds;
    Object.assign(ctx, { currentTime: time });
  };
  const jobs = new Set<() => void>();
  const timer = {
    every(ms: number, cb: () => void) {
      expect(ms).toBe(100);
      jobs.add(cb);
      return () => {
        jobs.delete(cb);
      };
    },
  };
  const manager = new AudioManager(
    () => ctx,
    () => time * 1000,
    timer,
  );
  const pump = (t: number) => {
    tick(t);
    for (const job of jobs) job();
  };
  const live = () => sources.filter((s) => !s.disconnect.mock.calls.length);
  function check(first: number) {
    expect(live()).toHaveLength(1);
    expect(notes.find((o) => !o.disconnect.mock.calls.length)?.frequency.value).toBe(first);
    expect(vi.getTimerCount()).toBe(1);
    expect(jobs.size).toBeLessThanOrEqual(1);
    expect(manager.snapshot().timerCount).toBe(jobs.size + 1);
  }
  return { ctx, manager, notes, sources, gains, timer, jobs, pump, tick, live, check };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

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

  it.each([true, false])(
    'defers classic mode writes until teardown (compressor=%s)',
    async (capable) => {
      const { manager, check, jobs, pump, sources } = rig(capable);
      manager.enableLiveRuntime();
      manager.setMusicState('service');
      manager.setHeat(82);
      manager.startMusic();
      expect(vi.getTimerCount() + jobs.size).toBe(0);
      await manager.unlock();
      check(261.63);
      expect(manager.snapshot()).toMatchObject({
        desiredState: 'service',
        heatTier: 3,
        timerCount: 2,
      });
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
    },
  );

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
  for (const state of ['title', 'morning', 'closing', 'evening'] as const)
    expect(modeForState(state)).toBe('prep');
  for (const state of ['service', 'lastCall', 'festival'] as const)
    expect(modeForState(state)).toBe('service');
});

it('hands off from the one synth to exact state/stem slices at the audio boundary and back', () => {
  const { ctx, pump, jobs, sources, gains, timer, live } = rig();
  const buffer = ctx.createBuffer(1, 500, 100);
  const slice = { buffer, startSeconds: 0.4, durationSeconds: 4 };
  const lookup = vi.fn<StemLookup>((id) =>
    id === 'music/service/base' || id === 'music/service/lead' ? slice : null,
  );
  const runtime = createMusicRuntime({ ctx, buses: { music: ctx.createGain() }, lookup, timer });
  const intent = { state: 'title' as const, heat: 0, paused: false };
  runtime.sync(true, 'service', intent);
  expect(runtime.snapshot()).toMatchObject({ playingMode: 'prep', timerCount: 2 });
  const at = 240 / 74;
  runtime.sync(true, 'prep', { ...intent, state: 'service' });
  pump(at - 0.25);
  pump(at - 0.25);
  expect(lookup.mock.calls.flat()).toEqual([
    'music/title/base',
    'music/service/base',
    'music/service/percussion',
    'music/service/arpeggio',
    'music/service/lead',
  ]);
  const [synth, base, lead] = sources;
  expect(sources).toHaveLength(3);
  for (const source of [base!, lead!]) {
    expect(source.buffer).toBe(buffer);
    expect(source.start).toHaveBeenCalledExactlyOnceWith(at, 0.4, 240 / 88);
  }
  expect(synth!.disconnect).not.toHaveBeenCalled();
  pump(at + 0.03);
  expect(synth!.disconnect).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  expect(jobs.size).toBe(1);
  const leadGain = gains.at(-1)!.gain;
  runtime.sync(true, 'prep', { state: 'service', heat: 80, paused: false });
  expect(leadGain.setTargetAtTime).toHaveBeenCalledWith(1, ctx.currentTime, 0.35);
  expect(live()).toHaveLength(2);
  runtime.sync(true, 'prep', { ...intent, state: 'evening' });
  const end = at + 240 / 88;
  pump(end - 0.1);
  expect(vi.getTimerCount()).toBe(0);
  lead!.onended!();
  pump(end);
  expect(live()).toHaveLength(1);
  expect(lead!.disconnect).toHaveBeenCalledOnce();
  expect(base!.disconnect).toHaveBeenCalledOnce();
  expect(runtime.snapshot().playingMode).toBe('prep');
  runtime.dispose();
  runtime.dispose();
  expect(jobs.size + vi.getTimerCount() + live().length).toBe(0);
});

it('cancels current and lookahead slices on late and backward pumps and on disposal', () => {
  const { ctx, timer, sources, pump, live, jobs } = rig();
  const buffer = ctx.createBuffer(1, 500, 100);
  const runtime = createMusicRuntime({
    ctx,
    timer,
    buses: { music: ctx.createGain() },
    lookup: () => ({ buffer, startSeconds: 0, durationSeconds: 2 }),
  });
  runtime.sync(true, 'prep', { state: 'festival', heat: 0, paused: false });
  pump(2.2);
  expect(live()).toHaveLength(2);
  pump(62.2);
  pump(62.2);
  expect(live()).toHaveLength(1);
  pump(1);
  expect(live()).toHaveLength(1);
  expect(sources.map((s) => s.start.mock.calls[0])).toEqual(
    [0, 2.5, 62.2, 1].map((t) => [t, 0, 2]),
  );
  expect(vi.getTimerCount()).toBe(0);
  runtime.dispose();
  pump(200);
  for (const source of sources) {
    expect(source.stop).toHaveBeenCalledOnce();
    expect(source.disconnect).toHaveBeenCalledOnce();
  }
  expect(live().length + jobs.size).toBe(0);
});

it('never starts an entire missed fallback bar exactly as the next one begins', async () => {
  const { manager, pump, sources, check } = rig();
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
  manager.stopMusic();
  manager.disposeLiveRuntime();
});

it('does not schedule even one stale synth loop when a gap straddles its lookahead', async () => {
  const { manager, pump, tick, sources } = rig();
  manager.enableLiveRuntime();
  manager.setMusicState('service');
  manager.startMusic();
  await manager.unlock();
  pump(240 / 88);
  pump(4.6);
  tick(64.6);
  vi.advanceTimersByTime(500);
  expect(sources).toHaveLength(1);
  pump(64.6);
  expect(sources).toHaveLength(2);
  manager.stopMusic();
  manager.disposeLiveRuntime();
});

it.each([true, false])(
  'does not acquire a timer or slice across teardown inside lookup (hit=%s)',
  (hit) => {
    const { ctx, timer, jobs, live } = rig();
    const buffer = ctx.createBuffer(1, 500, 100);
    const runtime = createMusicRuntime({
      ctx,
      timer,
      buses: { music: ctx.createGain() },
      lookup() {
        runtime.dispose();
        return hit ? { buffer, startSeconds: 0, durationSeconds: 2 } : null;
      },
    });
    runtime.sync(true, 'prep', { state: 'title', heat: 0, paused: false });
    expect(vi.getTimerCount() + jobs.size + live().length).toBe(0);
  },
);

it('keeps a service fade on one gain across an already scheduled bar', () => {
  const { ctx, timer, pump, sources, gains } = rig();
  const buffer = ctx.createBuffer(1, 500, 100);
  const runtime = createMusicRuntime({
    ctx,
    timer,
    buses: { music: ctx.createGain() },
    lookup: () => ({ buffer, startSeconds: 0, durationSeconds: 4 }),
  });
  const start = (heat: number) =>
    runtime.sync(true, 'prep', { state: 'service', heat, paused: false });
  start(0);
  const lead = gains.at(-1)!;
  const at = 240 / 88;
  pump(at - 0.1);
  start(85);
  expect(sources[7]!.connect.mock.calls[0]![0]).toBe(lead);
  expect(lead.gain.setTargetAtTime).toHaveBeenCalledExactlyOnceWith(1, at - 0.1, 0.35);
  pump(at);
  expect(lead.disconnect).not.toHaveBeenCalled();
  runtime.dispose();
  expect(lead.disconnect).toHaveBeenCalledOnce();
});
