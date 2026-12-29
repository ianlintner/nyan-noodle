import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from './manager';
import type { AudioBufferLike, MusicMode } from './synth';
import { COMPRESSOR_SETTINGS, type NativeAudioContextLike } from './runtimeTypes';

class Param {
  value = 1;
  setValueAtTime(value: number) {
    this.value = value;
  }
  linearRampToValueAtTime = this.setValueAtTime;
}

class Node {
  gain = new Param();
  output: Node | null = null;
  disconnected = false;
  connect(node: Node) {
    if (this.output) throw new Error('unexpected parallel route');
    this.output = node;
  }
  disconnect() {
    this.output = null;
    this.disconnected = true;
  }
  path(): Node[] {
    return [this, ...(this.output?.path() ?? [])];
  }
}

class Source extends Node {
  type: OscillatorType = 'sine';
  frequency = new Param();
  buffer: AudioBufferLike | null = null;
  loop = false;
  onended: (() => void) | null = null;
  startTime = Infinity;
  stopTime = Infinity;
  start(at = 0) {
    this.startTime = at;
  }
  stop(at = 0) {
    this.stopTime = at;
  }
}

function rig() {
  const sources: Source[] = [];
  const gains: Node[] = [];
  const compressors: Node[] = [];
  const source = (): Source => {
    // Check at allocation too, so a transient double graph cannot hide between samples.
    expect(gains.filter((g) => g.output === ctx.destination)).toHaveLength(1);
    const node = new Source();
    sources.push(node);
    return node;
  };
  const compressor = vi.fn(() => {
    const node = Object.assign(new Node(), {
      threshold: new Param(),
      knee: new Param(),
      ratio: new Param(),
      attack: new Param(),
      release: new Param(),
    });
    compressors.push(node);
    return node;
  });
  const ctx = {
    currentTime: 10,
    sampleRate: 8000,
    state: 'suspended',
    destination: new Node(),
    createGain() {
      const node = new Node();
      gains.push(node);
      return node;
    },
    createDynamicsCompressor: compressor,
    createOscillator: source,
    createBufferSource: source,
    createBuffer: (_channels: number, length: number, rate: number) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: vi.fn(async (): Promise<void> => undefined),
  } satisfies NativeAudioContextLike;
  const factory = vi.fn(() => ctx);
  const manager = new AudioManager(factory);
  // Trace from the actual scheduled sources, including the vinyl buffer, to the device.
  const heard = (at: number) =>
    sources.filter((s) => {
      const route = s.path();
      return (
        s.startTime <= at &&
        at < s.stopTime &&
        route.at(-1) === ctx.destination &&
        route.every((n) => n.gain.value > 0)
      );
    });
  function music(mode: MusicMode | null, live: boolean) {
    const notes = heard(ctx.currentTime + 0.15);
    const pitches =
      mode === 'prep'
        ? [220, 261.63, 523.26, 329.63, 110, 'vinyl']
        : mode === 'service'
          ? [261.63, 329.63, 659.26, 392, 130.815, 'vinyl']
          : [];
    expect(notes.map((n) => (n.buffer ? 'vinyl' : n.frequency.value))).toEqual(pitches);
    for (const n of notes) {
      expect(n.path().some((node) => compressors.includes(node))).toBe(live);
      expect(n.path()[2]!.gain.value).toBeCloseTo(
        live ? manager.state.music : manager.effectiveGain('music'),
      );
    }
    expect(gains.filter((g) => g.output === ctx.destination)).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(mode ? 1 : 0);
  }
  return { ctx, manager, factory, sources, gains, compressors, compressor, heard, music };
}

function pending() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('AudioManager opt-in live runtime', () => {
  it('records intent without creating a context and cancels it before unlock', async () => {
    const { manager, factory, compressors } = rig();
    expect(manager.enableLiveRuntime()).toBe(false);
    expect(factory).not.toHaveBeenCalled();
    expect(manager.snapshot()).toMatchObject({ liveRuntime: true, liveGraph: false });
    manager.disposeLiveRuntime();
    manager.disposeLiveRuntime();
    await manager.unlock();
    expect(manager.snapshot()).toMatchObject({ liveRuntime: false, buses: null });
    expect(compressors).toHaveLength(0);
  });

  it('waits for successful resume before building or scheduling; first awaited tap reaches live SFX', async () => {
    const { ctx, manager, gains, compressors, sources, heard, music } = rig();
    const wait = pending();
    ctx.resume.mockReturnValueOnce(wait.promise);
    manager.enableLiveRuntime();
    const unlock = manager.unlock();
    manager.startMusic();
    expect(manager.unlocked).toBe(true);
    expect(gains).toHaveLength(0);
    expect(sources).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    wait.resolve();
    await unlock;
    manager.play('click');
    const [click] = heard(10.01);
    expect(click!.frequency.value).toBe(980);
    expect(click!.path()[2]).toBe(gains[2]);
    expect(click!.path()).toContain(compressors[0]);
    expect(manager.snapshot().buses?.compressor).toEqual(COMPRESSOR_SETTINGS);
    expect(manager.snapshot().contextState).toBe('suspended'); // resume result, not a state heuristic
    music('prep', true);
  });

  it('defers a late opt-in during classic resume to the successful continuation', async () => {
    const { ctx, manager, compressors, music, gains, heard } = rig();
    const wait = pending();
    ctx.resume.mockReturnValueOnce(wait.promise);
    const unlock = manager.unlock();
    expect(manager.snapshot().buses).toBeNull();
    expect(gains).toHaveLength(3);
    manager.play('click');
    expect(heard(10.01).map((s) => s.frequency.value)).toEqual([980]);
    manager.startMusic();
    expect(manager.enableLiveRuntime()).toBe(false);
    expect(compressors).toHaveLength(0);
    music('prep', false);
    wait.resolve();
    await unlock;
    music('prep', true);
  });

  it('keeps the wish but no graph after rejected resume and retries on the same context', async () => {
    const { ctx, factory, manager, music, gains } = rig();
    manager.enableLiveRuntime();
    manager.startMusic();
    ctx.resume.mockRejectedValueOnce(new Error('gesture required'));
    const error = await manager.unlock().catch((reason) => reason);
    expect(manager.snapshot()).toMatchObject({ liveRuntime: true, liveGraph: false });
    expect(gains).toHaveLength(0);
    expect(error).toEqual(new Error('gesture required'));
    await manager.unlock();
    expect(factory).toHaveBeenCalledOnce();
    music('prep', true);
  });

  it('does not serialize taps behind a hung resume; concurrent successes build once', async () => {
    const { ctx, factory, manager, music, compressor, sources } = rig();
    const wait = pending();
    ctx.resume.mockReturnValueOnce(wait.promise);
    manager.enableLiveRuntime();
    manager.startMusic();
    const first = manager.unlock();
    expect(sources).toHaveLength(0);
    await Promise.all([manager.unlock(), manager.unlock()]);
    music('prep', true);
    wait.resolve();
    await first;
    await manager.unlock();
    expect(factory).toHaveBeenCalledOnce();
    expect(compressor).toHaveBeenCalledOnce();
    expect(sources.filter((s) => s.buffer)).toHaveLength(1);
    music('prep', true);
  });

  it('cancels pending opt-in and resumes classic, then permits a fresh opt-in', async () => {
    const { ctx, manager, music, compressor } = rig();
    const wait = pending();
    ctx.resume.mockReturnValueOnce(wait.promise);
    manager.enableLiveRuntime();
    const unlock = manager.unlock();
    manager.startMusic();
    manager.disposeLiveRuntime();
    wait.resolve();
    await unlock;
    expect(compressor).not.toHaveBeenCalled();
    music('prep', false);
    expect(manager.enableLiveRuntime()).toBe(true);
    music('prep', true);
  });

  it('keeps effectiveGain and classic gain weights unchanged on the live graph', async () => {
    const { manager } = rig();
    manager.enableLiveRuntime();
    await manager.unlock();
    manager.configure({ master: 0.5, music: 0.4, sfx: 0.8, muted: false });
    expect(manager.effectiveGain('music')).toBeCloseTo(0.2);
    expect(manager.effectiveGain('sfx')).toBeCloseTo(0.4);
    const buses = manager.snapshot().buses!;
    expect(buses).toMatchObject({ master: 0.5, music: 0.4, sfx: 0.8 });
    expect(buses.ambience).toBeCloseTo(0.4 * 0.85);
    expect(buses.voice).toBeCloseTo(0.8 * 0.9);
    // Master appears once: route product equals the legacy channelGain value.
    expect(buses.master * buses.music).toBeCloseTo(manager.effectiveGain('music'));
    expect(buses.master * buses.sfx).toBeCloseTo(manager.effectiveGain('sfx'));
    manager.setMuted(true);
    expect(manager.effectiveGain('music')).toBe(0);
    expect(manager.snapshot().buses?.master).toBe(0);
    manager.setVolume('music', 2);
    expect(manager.state.music).toBe(1);
    expect(manager.snapshot().buses).toMatchObject({ master: 0, music: 1, ambience: 0.85 });
  });
  describe.each([false, true])('late opt-in: %s', (late) => {
    it.each(['missing', 'constructor', 'connect'])(
      'keeps classic audible on %s failure',
      async (failure) => {
        const { ctx, manager, factory, compressor, gains, compressors, music, heard, sources } =
          rig();
        manager.startMusic();
        if (late) await manager.unlock();
        const old = sources.slice();
        const before = gains.length;
        if (failure === 'missing') Reflect.deleteProperty(ctx, 'createDynamicsCompressor');
        if (failure === 'constructor')
          compressor.mockImplementation(() => {
            throw new Error('constructor');
          });
        if (failure === 'connect') {
          const make = compressor.getMockImplementation()!;
          compressor.mockImplementation(() => {
            const node = make();
            node.connect = () => {
              throw new Error('connect');
            };
            return node;
          });
        }
        manager.enableLiveRuntime();
        await manager.unlock();
        if (late) expect(sources).toEqual(old);
        const partial = gains.slice(before).filter((g) => !g.path().includes(ctx.destination));
        expect.soft([...partial, ...compressors].every((g) => g.disconnected)).toBe(true);
        music('prep', false);
        manager.play('click');
        expect(heard(10.01).map((s) => s.frequency.value)).toEqual([980]);
        manager.disposeLiveRuntime();
        expect(manager.snapshot().liveRuntime).toBe(false);
        ctx.createDynamicsCompressor = compressor;
        expect(manager.enableLiveRuntime()).toBe(false);
        await manager.unlock();
        expect(compressor).toHaveBeenCalledTimes(failure === 'missing' ? 0 : 1);
        expect(factory).toHaveBeenCalledOnce();
        music('prep', false);
      },
    );
  });

  it.each(['prep', 'service'] as const)('preserves wanted %s on teardown', async (mode) => {
    const { manager, music, sources, ctx } = rig();
    manager.enableLiveRuntime();
    manager.setMusicMode(mode);
    manager.startMusic();
    await manager.unlock();
    music(mode, true);
    ctx.currentTime += 0.15;
    const live = sources.slice();
    manager.disposeLiveRuntime();
    manager.disposeLiveRuntime();
    expect(live.every((s) => s.stopTime === ctx.currentTime && s.disconnected)).toBe(true);
    music(mode, false);
    expect(manager.enableLiveRuntime()).toBe(true);
    music(mode, true);
  });

  it.each(['prep', 'service'] as const)('never restarts stopped %s', async (mode) => {
    const { manager, music, sources } = rig();
    manager.enableLiveRuntime();
    await manager.unlock();
    manager.setMusicMode(mode);
    manager.startMusic();
    music(mode, true);
    manager.stopMusic();
    const count = sources.length;
    music(null, true);
    manager.disposeLiveRuntime();
    music(null, false);
    expect(sources).toHaveLength(count);
    manager.startMusic();
    music(mode, false);
  });

  it('changing modes never schedules unwanted music, not even transiently', async () => {
    const { manager, sources, music } = rig();
    await manager.unlock();
    manager.setMusicMode('service');
    manager.enableLiveRuntime();
    manager.setMusicMode('prep');
    manager.stopMusic();
    manager.setMusicMode('service');
    expect(sources).toHaveLength(0);
    music(null, true);
    manager.startMusic();
    music('service', true);
    manager.setMusicMode('prep');
    music('prep', true);
  });

  it.each([false, true])('stops cues and reroutes from live=%s', async (live) => {
    const { manager, sources, ctx, music, factory, heard, gains, compressors } = rig();
    if (live) manager.enableLiveRuntime();
    await manager.unlock();
    manager.startMusic();
    music('prep', live);
    ctx.currentTime += 0.15;
    manager.play('servePerfect');
    const old = sources.slice();
    const buses = gains.slice(0, live ? 7 : 3);
    ctx.currentTime += 0.02;
    expect(heard(ctx.currentTime)).toContain(old.at(-3));
    expect(old.at(-1)!.startTime).toBeGreaterThan(ctx.currentTime);
    if (live) manager.disposeLiveRuntime();
    else {
      expect(manager.enableLiveRuntime()).toBe(true);
      expect(manager.enableLiveRuntime()).toBe(false);
    }
    expect(buses.every((b) => !b.output)).toBe(true);
    expect(compressors).toHaveLength(1);
    expect(factory).toHaveBeenCalledOnce();
    expect.soft(old.every((s) => s.stopTime === ctx.currentTime && s.disconnected)).toBe(true);
    music('prep', !live);
    manager.play('coins');
    const coins = heard(ctx.currentTime + 0.065);
    expect(coins.map((s) => s.frequency.value)).toEqual([1046, 1568]);
    for (const coin of coins) {
      expect(coin.path()[2]!.gain.value).toBeCloseTo(
        live ? manager.effectiveGain('sfx') : manager.state.sfx,
      );
      expect(coin.path().includes(compressors[0]!)).toBe(!live);
    }
    manager.setMuted(true);
    const count = sources.length;
    manager.play('click');
    expect(sources).toHaveLength(count);
    expect(heard(ctx.currentTime + 0.065)).toHaveLength(0);
  });
});
