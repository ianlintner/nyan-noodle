import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from './manager';
import type {
  AudioBufferLike,
  AudioContextLike,
  AudioNodeLike,
  BufferSourceLike,
  GainLike,
  OscillatorLike,
} from './synth';
import { DEFAULT_AUDIO_SETTINGS } from './settings';

interface Fake {
  ctx: AudioContextLike;
  gains: FakeGain[];
  oscillators: FakeOscillator[];
  sources: FakeBufferSource[];
}

class FakeGain implements GainLike {
  gain = {
    value: 1,
    setValueAtTime: vi.fn((value: number) => (this.gain.value = value)),
    linearRampToValueAtTime: vi.fn((value: number) => (this.gain.value = value)),
  };
  connections: AudioNodeLike[] = [];
  connect(node: AudioNodeLike): void {
    this.connections.push(node);
  }
  disconnect(): void {
    this.connections = [];
  }
}

class FakeOscillator implements OscillatorLike {
  type: OscillatorType = 'sine';
  frequency = {
    value: 0,
    setValueAtTime: vi.fn((value: number) => (this.frequency.value = value)),
    linearRampToValueAtTime: vi.fn((value: number) => (this.frequency.value = value)),
  };
  started: number[] = [];
  stopped: number[] = [];
  connections: AudioNodeLike[] = [];
  connect(node: AudioNodeLike): void {
    this.connections.push(node);
  }
  disconnect(): void {
    this.connections = [];
  }
  start(when = 0): void {
    this.started.push(when);
  }
  stop(when = 0): void {
    this.stopped.push(when);
  }
}

class FakeBufferSource implements BufferSourceLike {
  buffer: AudioBufferLike | null = null;
  loop = false;
  started = 0;
  stopped = 0;
  connect(): void {}
  disconnect(): void {}
  start(when = 0): void {
    this.started = when;
  }
  stop(when = 0): void {
    this.stopped = when;
  }
}

function fakeContext(): Fake {
  const gains: FakeGain[] = [];
  const oscillators: FakeOscillator[] = [];
  const sources: FakeBufferSource[] = [];
  const ctx: AudioContextLike = {
    currentTime: 10,
    sampleRate: 44100,
    destination: { connect(): void {}, disconnect(): void {} },
    createGain: () => {
      const g = new FakeGain();
      gains.push(g);
      return g;
    },
    createOscillator: () => {
      const o = new FakeOscillator();
      oscillators.push(o);
      return o;
    },
    createBufferSource: () => {
      const s = new FakeBufferSource();
      sources.push(s);
      return s;
    },
    createBuffer: (_channels, length, sampleRate) => ({
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: vi.fn(async () => undefined),
  };
  return { ctx, gains, oscillators, sources };
}

describe('AudioManager', () => {
  it('does not create a context before a user gesture', async () => {
    const factory = vi.fn(() => fakeContext().ctx);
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
    const fake = fakeContext();
    const manager = new AudioManager(() => fake.ctx);
    await manager.unlock();
    const [master, music, sfx] = fake.gains;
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
    const fake = fakeContext();
    const manager = new AudioManager(() => fake.ctx);
    manager.startMusic();
    expect(fake.oscillators).toHaveLength(0);
    await manager.unlock();
    manager.setMusicMode('service');
    manager.startMusic();
    expect(manager.snapshot()).toMatchObject({ mode: 'service', musicWanted: true });
    expect(fake.oscillators.length).toBeGreaterThan(0);
    expect(fake.sources.length).toBeGreaterThan(0);
    const before = fake.oscillators.length;
    manager.stopMusic();
    manager.play('coins');
    expect(fake.oscillators.length).toBeGreaterThan(before);
    manager.setMuted(true);
    const mutedCount = fake.oscillators.length;
    manager.play('click');
    expect(fake.oscillators).toHaveLength(mutedCount);
    manager.stopMusic();
  });

  it('stopping music silences sources already scheduled ahead', async () => {
    const fake = fakeContext();
    const manager = new AudioManager(() => fake.ctx);
    await manager.unlock();
    manager.setMusicMode('service');
    manager.startMusic();
    expect(fake.sources.length).toBeGreaterThan(0);
    const scheduled = [...fake.oscillators, ...fake.sources];
    const stoppedAt = (s: (typeof scheduled)[number]): boolean =>
      Array.isArray(s.stopped) ? s.stopped.includes(10) : s.stopped === 10;
    expect(scheduled.every((s) => !stoppedAt(s))).toBe(true);
    manager.stopMusic();
    // Every scheduled source received a stop() at the current time; none keep playing.
    expect(scheduled.every(stoppedAt)).toBe(true);
  });

  it('sweeps pitch across the audible duration of an effect', async () => {
    const fake = fakeContext();
    const manager = new AudioManager(() => fake.ctx);
    await manager.unlock();
    manager.play('sizzle');
    const osc = fake.oscillators[0]!;
    expect(osc.frequency.setValueAtTime).toHaveBeenCalledWith(2600, 10);
    expect(osc.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
      900,
      expect.closeTo(10 + 0.35 * 0.9, 5),
    );
  });

  it('keeps first-tap music and click available synchronously before classic resume', async () => {
    const fake = fakeContext();
    const manager = new AudioManager(() => fake.ctx);
    const unlock = manager.unlock();
    manager.startMusic();
    manager.play('click');
    expect(fake.sources).toHaveLength(1);
    expect(fake.oscillators.at(-1)!.frequency.value).toBe(980);
    await unlock;
    expect(fake.sources).toHaveLength(1);
    manager.stopMusic();
  });

  it('forgets finished cues even when a legacy source sends no ended event', async () => {
    const fake = fakeContext();
    const manager = new AudioManager(() => fake.ctx);
    await manager.unlock();
    manager.play('coins');
    expect(manager.snapshot().activeCues).toBe(1);
    const old = [...fake.oscillators, ...fake.gains.slice(3)];
    Object.assign(fake.ctx, { currentTime: 11 });
    manager.play('click');
    expect(old.every((node) => node.connections.length === 0)).toBe(true);
    expect(manager.snapshot().activeCues).toBe(1);
    const click = fake.oscillators.at(-1)! as FakeOscillator & { onended(): void };
    click.onended();
    await Promise.resolve();
    expect(manager.snapshot().activeCues).toBe(0);
  });

  it('retries a rejected classic resume without replacing the first graph', async () => {
    const { ctx, gains, sources } = fakeContext();
    vi.mocked(ctx.resume).mockRejectedValueOnce(new Error('suspended'));
    const manager = new AudioManager(() => ctx);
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

function voiceRig(capable = true) {
  const fake = fakeContext();
  if (capable) {
    Object.assign(fake.ctx, {
      createDynamicsCompressor: () =>
        Object.assign(new FakeGain(), {
          threshold: {},
          knee: {},
          ratio: {},
          attack: {},
          release: {},
        }),
    });
  }
  const clock = { ms: 0 };
  const manager = new AudioManager(
    () => fake.ctx,
    () => clock.ms,
  );
  return { ...fake, manager, clock };
}

describe('voice limits only after opt-in', () => {
  it.each([true, false])(
    'bounds bursts even on a fallback route (compressor=%s)',
    async (capable) => {
      const { manager, oscillators, clock } = voiceRig(capable);
      await manager.unlock();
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
    },
  );

  it('does not keep a thirteenth cue when classic opts in mid-build on a shared bus', async () => {
    const { manager, clock, ctx, oscillators } = voiceRig(false);
    await manager.unlock();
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
    const { manager, gains, oscillators } = voiceRig();
    manager.enableLiveRuntime();
    await manager.unlock();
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
    const { manager, clock, ctx, oscillators } = voiceRig();
    manager.enableLiveRuntime();
    await manager.unlock();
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

  it('rejects new cues after playback stalls instead of stacking them at one timestamp', async () => {
    const { manager, clock, ctx, oscillators } = voiceRig();
    manager.enableLiveRuntime();
    await manager.unlock();
    Object.assign(ctx, { state: 'running' });
    expect(manager.play('coins')).toBe(true);
    Object.assign(ctx, { state: 'suspended' });
    clock.ms = 60000;
    expect(manager.play('coins')).toBe(false);
    expect(manager.play('click')).toBe(false);
    expect(oscillators).toHaveLength(2);
    Object.assign(ctx, { state: 'running' });
    expect(manager.play('coins')).toBe(true);
  });

  it('widens the meow cooldown to 2000 ms at speed >= 4 only', async () => {
    const { manager, clock } = voiceRig();
    manager.enableLiveRuntime();
    await manager.unlock();
    manager.setPlaybackSpeed(4);
    expect(manager.play('meow')).toBe(true);
    clock.ms = 1500;
    expect(manager.play('meow')).toBe(false);
    clock.ms = 2000;
    expect(manager.play('meow')).toBe(true);
    manager.setPlaybackSpeed(1);
    clock.ms = 3200;
    expect(manager.play('meow')).toBe(false); // equal-priority voice cap
  });
});
