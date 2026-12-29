import { describe, expect, it, vi } from 'vitest';
import { AMBIENCE_SCALE, VOICE_SCALE, busLevels, createAudioBuses } from './buses';
import {
  COMPRESSOR_SETTINGS,
  type CompressorNodeLike,
  type NativeAudioContextLike,
} from './runtimeTypes';
import type { AudioNodeLike, GainLike } from './synth';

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

class FakeCompressor implements CompressorNodeLike {
  threshold = { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
  knee = { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
  ratio = { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
  attack = { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
  release = { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} };
  connections: AudioNodeLike[] = [];
  connect(node: AudioNodeLike): void {
    this.connections.push(node);
  }
  disconnect(): void {
    this.connections = [];
  }
}

function fakeContext(withCompressor: boolean) {
  const gains: FakeGain[] = [];
  const compressors: FakeCompressor[] = [];
  const destination: AudioNodeLike = { connect(): void {}, disconnect(): void {} };
  const base = {
    currentTime: 10,
    sampleRate: 44100,
    destination,
    createGain: () => {
      const g = new FakeGain();
      gains.push(g);
      return g;
    },
    createOscillator: () => {
      throw new Error('unused');
    },
    createBufferSource: () => {
      throw new Error('unused');
    },
    createBuffer: (_c: number, length: number, sampleRate: number) => ({
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: async () => undefined,
  };
  const ctx: NativeAudioContextLike = withCompressor
    ? {
        ...base,
        createDynamicsCompressor: () => {
          const c = new FakeCompressor();
          compressors.push(c);
          return c;
        },
      }
    : (base as NativeAudioContextLike);
  return { ctx, gains, compressors, destination };
}

describe('busLevels', () => {
  it('derives ambience and voice from music/sfx and applies mute at master only', () => {
    const levels = busLevels({ master: 0.8, music: 0.5, sfx: 0.9, muted: false });
    expect(levels.music).toBe(0.5);
    expect(levels.ambience).toBeCloseTo(0.5 * AMBIENCE_SCALE);
    expect(levels.sfx).toBe(0.9);
    expect(levels.voice).toBeCloseTo(0.9 * VOICE_SCALE);
    expect(levels.master).toBe(0.8);
    const muted = busLevels({ master: 0.8, music: 0.5, sfx: 0.9, muted: true });
    expect(muted.master).toBe(0);
    // Individual faders keep their positions while muted.
    expect(muted.music).toBe(0.5);
  });

  it('clamps non-finite and out-of-range values safely', () => {
    const levels = busLevels({
      master: Number.NaN,
      music: 4,
      sfx: -2,
      muted: false,
    });
    expect(levels.master).toBe(0);
    expect(levels.music).toBe(1);
    expect(levels.sfx).toBe(0);
  });
});

describe('createAudioBuses', () => {
  it('wires four input gains through separate ducks into one compressor then master then destination', () => {
    const fake = fakeContext(true);
    const buses = createAudioBuses(fake.ctx);
    expect(fake.gains).toHaveLength(7);
    expect(fake.compressors).toHaveLength(1);
    const [music, ambience, sfx, voice, master, musicDuck, ambienceDuck] = fake.gains;
    const compressor = fake.compressors[0]!;
    expect(buses.music).toBe(music);
    expect(buses.master).toBe(master);
    // Music and ambience route through their own duck gains; SFX and voice go direct.
    expect(music!.connections).toEqual([musicDuck]);
    expect(ambience!.connections).toEqual([ambienceDuck]);
    expect(musicDuck!.connections).toEqual([compressor]);
    expect(ambienceDuck!.connections).toEqual([compressor]);
    expect(sfx!.connections).toEqual([compressor]);
    expect(voice!.connections).toEqual([compressor]);
    expect(compressor.connections).toEqual([master]);
    expect(master!.connections).toEqual([fake.destination]);
  });

  it('configures the compressor guard with the contract values', () => {
    const fake = fakeContext(true);
    createAudioBuses(fake.ctx);
    const compressor = fake.compressors[0]!;
    expect(compressor.threshold.value).toBe(COMPRESSOR_SETTINGS.thresholdDb);
    expect(compressor.knee.value).toBe(COMPRESSOR_SETTINGS.kneeDb);
    expect(compressor.ratio.value).toBe(COMPRESSOR_SETTINGS.ratio);
    expect(compressor.attack.value).toBe(COMPRESSOR_SETTINGS.attackSeconds);
    expect(compressor.release.value).toBe(COMPRESSOR_SETTINGS.releaseSeconds);
  });

  it('applies master exactly once: input buses stay at fader values, master carries mute and level', () => {
    const fake = fakeContext(true);
    const buses = createAudioBuses(fake.ctx);
    buses.configure({ master: 0.5, music: 0.4, sfx: 0.8, muted: false });
    const master = buses.master.gain.value;
    const music = buses.music.gain.value;
    const ambience = buses.ambience.gain.value;
    const sfx = buses.sfx.gain.value;
    const voice = buses.voice.gain.value;
    expect(master).toBe(0.5);
    expect(music).toBeCloseTo(0.4);
    expect(ambience).toBeCloseTo(0.4 * AMBIENCE_SCALE);
    expect(sfx).toBeCloseTo(0.8);
    expect(voice).toBeCloseTo(0.8 * VOICE_SCALE);
    // Total music route product equals the legacy single-multiplication channel gain.
    expect(master * music).toBeCloseTo(0.5 * 0.4);
    expect(master * sfx).toBeCloseTo(0.5 * 0.8);
    buses.configure({ master: 0.5, music: 0.4, sfx: 0.8, muted: true });
    expect(buses.master.gain.value).toBe(0);
    expect(buses.music.gain.value).toBeCloseTo(0.4);
    expect(buses.snapshot()).toMatchObject({ master: 0, music: 0.4, sfx: 0.8, disposed: false });
  });

  it('ducks only the music/ambience auxiliary gains', () => {
    const fake = fakeContext(true);
    const buses = createAudioBuses(fake.ctx);
    const [, , , , , musicDuck, ambienceDuck] = fake.gains;
    buses.duck(0.58, 2, 0.035);
    expect(musicDuck!.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.58, 2 + 0.035);
    expect(ambienceDuck!.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.58, 2 + 0.035);
    expect(buses.music.gain.value).toBe(1);
    expect(buses.ambience.gain.value).toBeCloseTo(AMBIENCE_SCALE);
  });

  it('disposes idempotently and ignores later configuration', () => {
    const fake = fakeContext(true);
    const buses = createAudioBuses(fake.ctx);
    buses.configure({ master: 0.5, music: 0.4, sfx: 0.8, muted: false });
    buses.dispose();
    expect(fake.gains.every((g) => g.connections.length === 0)).toBe(true);
    expect(fake.compressors[0]!.connections).toHaveLength(0);
    buses.dispose();
    buses.configure({ master: 0.1, music: 0.1, sfx: 0.1, muted: false });
    expect(buses.snapshot().disposed).toBe(true);
    expect(buses.snapshot().master).toBe(0.5);
  });

  it('disconnects the entire graph if setting the initial levels fails', () => {
    const { ctx, gains, compressors } = fakeContext(true);
    const make = ctx.createGain;
    ctx.createGain = () => {
      const node = make();
      node.gain.setValueAtTime = () => {
        throw new Error('gain failed');
      };
      return node;
    };
    expect(() => createAudioBuses(ctx)).toThrow('gain failed');
    expect(gains.every((g) => !g.connections.length)).toBe(true);
    expect(compressors[0]!.connections).toHaveLength(0);
  });

  it('refuses a context without compressor support instead of throwing inside callers', () => {
    const fake = fakeContext(false);
    expect(() => createAudioBuses(fake.ctx)).toThrow(/compression/i);
  });
});
