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
import type { CompressorNodeLike, NativeAudioContextLike } from './runtimeTypes';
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

  it('keeps working when WebAudio is unavailable', async () => {
    const manager = new AudioManager(() => {
      throw new Error('no device');
    });
    await expect(manager.unlock()).resolves.toBeUndefined();
    expect(manager.unlocked).toBe(false);
    manager.play('meow');
  });
});

type FakeManager = AudioManager & { enableLiveRuntime(): boolean };

interface NativeFake {
  ctx: NativeAudioContextLike;
  gains: NativeGain[];
  compressors: NativeCompressor[];
  oscillators: StubSource[];
  destination: AudioNodeLike;
}

class NativeGain implements GainLike {
  private level = { value: 1, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
  get gain() {
    return this.level;
  }
  connections: AudioNodeLike[] = [];
  connect(node: AudioNodeLike): void {
    this.connections.push(node);
  }
  disconnect(): void {
    this.connections = [];
  }
}

function nativeParam() {
  return { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
}

class NativeCompressor implements CompressorNodeLike {
  threshold = nativeParam();
  knee = nativeParam();
  ratio = nativeParam();
  attack = nativeParam();
  release = nativeParam();
  connections: AudioNodeLike[] = [];
  connect(node: AudioNodeLike): void {
    this.connections.push(node);
  }
  disconnect(): void {
    this.connections = [];
  }
}

interface StubSource {
  type: OscillatorType;
  frequency: { value: number; setValueAtTime(): void; linearRampToValueAtTime(): void };
  buffer: AudioBufferLike | null;
  loop: boolean;
  started: number[];
  stopped: number[];
  connect(): void;
  disconnect(): void;
  start(when?: number): void;
  stop(when?: number): void;
}

function stubSource(): StubSource {
  const source: StubSource = {
    type: 'sine',
    frequency: { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} },
    buffer: null,
    loop: false,
    started: [],
    stopped: [],
    connect(): void {},
    disconnect(): void {},
    start(when = 0): void {
      source.started.push(when);
    },
    stop(when = 0): void {
      source.stopped.push(when);
    },
  };
  return source;
}

function nativeContext(): NativeFake {
  const gains: NativeGain[] = [];
  const compressors: NativeCompressor[] = [];
  const oscillators: StubSource[] = [];
  const destination: AudioNodeLike = { connect(): void {}, disconnect(): void {} };
  const ctx: NativeAudioContextLike = {
    currentTime: 10,
    sampleRate: 44100,
    state: 'suspended',
    destination,
    createGain: () => {
      const g = new NativeGain();
      gains.push(g);
      return g;
    },
    createDynamicsCompressor: () => {
      const c = new NativeCompressor();
      compressors.push(c);
      return c;
    },
    createOscillator: () => {
      const o = stubSource();
      oscillators.push(o);
      return o as unknown as OscillatorLike;
    },
    createBufferSource: () => stubSource() as unknown as BufferSourceLike,
    createBuffer: (_channels, length, sampleRate) => ({
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: vi.fn(async () => undefined),
  };
  return { ctx, gains, compressors, oscillators, destination };
}
describe('AudioManager opt-in live runtime', () => {
  it('enableLiveRuntime sets intent without creating a context', () => {
    const factory = vi.fn(() => nativeContext().ctx);
    const manager: FakeManager = new AudioManager(factory);
    expect(manager.enableLiveRuntime()).toBe(false);
    expect(factory).not.toHaveBeenCalled();
    expect(manager.snapshot()).toMatchObject({ liveRuntime: true, liveGraph: false });
  });
  it('classic callers never build the five-bus graph', async () => {
    const fake = nativeContext();
    const manager: FakeManager = new AudioManager(() => fake.ctx);
    await manager.unlock();
    expect(manager.snapshot().liveGraph).toBe(false);
    expect(fake.compressors).toHaveLength(0);
    expect(fake.gains).toHaveLength(3);
    expect(manager.snapshot().buses).toBeNull();
  });
  it('builds the five-bus graph only after unlock succeeds', async () => {
    const fake = nativeContext();
    const manager: FakeManager = new AudioManager(() => fake.ctx);
    manager.enableLiveRuntime();
    expect(fake.compressors).toHaveLength(0);
    await manager.unlock();
    expect(fake.compressors).toHaveLength(1);
    expect(fake.compressors).toHaveLength(1);
    const snapshot = manager.snapshot();
    expect(snapshot.buses?.compressor).toEqual({
      thresholdDb: -3,
      kneeDb: 6,
      ratio: 4,
      attackSeconds: 0.003,
      releaseSeconds: 0.25,
    });
    expect(snapshot.contextState).toBe('suspended');
  });
  it('activation after unlock reconnects once and repeated activation is a no-op', async () => {
    const fake = nativeContext();
    const factory = vi.fn(() => fake.ctx);
    const manager: FakeManager = new AudioManager(factory);
    await manager.unlock();
    expect(fake.gains).toHaveLength(3);
    expect(manager.enableLiveRuntime()).toBe(true);
    expect(fake.compressors).toHaveLength(1);
    // The classic buses were detached from the destination.
    expect(fake.gains.slice(0, 3).every((g) => g.connections.length === 0)).toBe(true);
    expect(manager.enableLiveRuntime()).toBe(false);
    expect(fake.compressors).toHaveLength(1);
    expect(factory).toHaveBeenCalledTimes(1);
  });
  it('keeps effectiveGain and classic gain weights unchanged on the live graph', async () => {
    const fake = nativeContext();
    const manager: FakeManager = new AudioManager(() => fake.ctx);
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
  it('routes SFX into the live sfx bus and respects mute', async () => {
    const fake = nativeContext();
    const manager: FakeManager = new AudioManager(() => fake.ctx);
    manager.enableLiveRuntime();
    await manager.unlock();
    const sfx = fake.gains[2]!;
    const before = sfx.connections.length;
    manager.play('coins');
    expect(fake.oscillators.length).toBeGreaterThan(0);
    expect(sfx.connections.length).toBe(before);
    manager.setMuted(true);
    const muted = fake.oscillators.length;
    manager.play('click');
    expect(fake.oscillators).toHaveLength(muted);
  });
});
