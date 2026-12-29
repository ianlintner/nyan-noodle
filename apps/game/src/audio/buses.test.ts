import { describe, expect, it } from 'vitest';
import { AMBIENCE_SCALE, VOICE_SCALE, busLevels, createAudioBuses } from './buses';
import {
  COMPRESSOR_SETTINGS,
  type CompressorNodeLike,
  type NativeAudioContextLike,
} from './runtimeTypes';
import type { AudioNodeLike, GainLike } from './synth';

type Event = { time: number; value: number; ramp: boolean };

// Web Audio's set/linear subset. A ramp interpolates from the previous event, not
// from when the call was made. Equal-time events retain insertion order.
class Param {
  private events: Event[] = [];
  get value(): number {
    return this.at(10);
  }
  at(time: number): number {
    let last = { time: 10, value: 1 };
    for (const event of this.events) {
      if (event.time > time) {
        if (!event.ramp) break;
        const fraction = (time - last.time) / (event.time - last.time);
        return last.value + fraction * (event.value - last.value);
      }
      last = event;
    }
    return last.value;
  }
  private add(event: Event): void {
    if (!Number.isFinite(event.time) || event.time < 0 || !Number.isFinite(event.value)) {
      throw new RangeError('invalid automation');
    }
    this.events.push({ ...event, time: Math.max(10, event.time) });
    this.events.sort((a, b) => a.time - b.time);
  }
  setValueAtTime(value: number, time: number): void {
    this.add({ value, time, ramp: false });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.add({ value, time, ramp: true });
  }
  cancelScheduledValues(time: number): void {
    if (!Number.isFinite(time) || time < 0) throw new RangeError('invalid cancellation');
    this.events = this.events.filter((event) => event.time < time);
  }
}

class FakeGain implements GainLike {
  gain = new Param();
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

function timeline() {
  const { ctx, gains } = fakeContext(true);
  const buses = createAudioBuses(ctx);
  return { ctx, buses, music: gains[5]!.gain, ambience: gains[6]!.gain };
}

describe('duck automation', () => {
  it('holds unity until the future attack and holds the dip until release', () => {
    const { buses, music, ambience } = timeline();
    buses.duck(0.58, 11, 0.035);
    buses.duck(1, 11.45, 0.45);
    for (const param of [music, ambience]) {
      expect(param.at(10.9)).toBe(1);
      expect(param.at(11.0175)).toBeCloseTo(0.79);
      expect(param.at(11.3)).toBeCloseTo(0.58);
      expect(param.at(11.675)).toBeCloseTo(0.79);
      expect(param.at(12)).toBe(1);
    }
    expect(buses.music.gain.value).toBe(1);
    expect(buses.ambience.gain.value).toBeCloseTo(AMBIENCE_SCALE);
  });

  it('cuts a release at its interpolated value without moving earlier samples', () => {
    const { buses, music } = timeline();
    buses.duck(0.4, 10);
    buses.duck(1, 11, 2);
    buses.duck(0.2, 12, 1);
    expect(music.at(10.8)).toBeCloseTo(0.4);
    expect(music.at(11.5)).toBeCloseTo(0.55);
    expect(music.at(12)).toBeCloseTo(0.7);
    expect(music.at(12.5)).toBeCloseTo(0.45);
    expect(music.at(14)).toBeCloseTo(0.2);
  });

  it('rewrites out of order even inside an attack with a queued release', () => {
    const { buses, music } = timeline();
    buses.duck(0.2, 11, 2);
    buses.duck(1, 15, 1);
    buses.duck(0.4, 12, 1);
    expect(music.at(11.5)).toBeCloseTo(0.8);
    expect(music.at(12.5)).toBeCloseTo(0.5);
    expect(music.at(16)).toBeCloseTo(0.4);
    buses.duck(0.3, 12, 0);
    expect(music.at(11.5)).toBeCloseTo(0.8);
    expect(music.at(12)).toBeCloseTo(0.3);
    expect(music.at(16)).toBeCloseTo(0.3);
  });

  it('preserves the attack when editing a release exactly as the clock reaches it', () => {
    const { ctx, buses, music } = timeline();
    buses.duck(0.2, 10, 2);
    buses.duck(1, 12, 2);
    Object.assign(ctx, { currentTime: 12 });
    buses.duck(0.5, 9, 1);
    expect(music.at(11)).toBeCloseTo(0.6);
    expect(music.at(12.5)).toBeCloseTo(0.35);
    expect(music.at(14)).toBeCloseTo(0.5);
  });

  it('schedules anchored ramps even on a minimal parameter without cancellation', () => {
    const { buses, music } = timeline();
    Object.assign(music, { cancelScheduledValues: undefined });
    buses.duck(0.4, 11, 1);
    buses.duck(1, 14, 1);
    expect(music.at(10.5)).toBe(1);
    expect(music.at(11.5)).toBeCloseTo(0.7);
    expect(music.at(13)).toBeCloseTo(0.4);
    expect(music.at(14.5)).toBeCloseTo(0.7);
  });

  it('keeps music and ambience on independent timelines, including same-time edits', () => {
    const { buses, music, ambience } = timeline();
    buses.duck(0.38, 11, 1, 'music');
    buses.duck(0.25, 10, 2, 'ambience');
    buses.duck(1, 12, 1, 'music');
    buses.duck(0.82, 11, 1, 'ambience');
    expect(music.at(11.5)).toBeCloseTo(0.69);
    expect(ambience.at(10.5)).toBeCloseTo(0.8125);
    expect(ambience.at(11)).toBeCloseTo(0.625);
    expect(ambience.at(12)).toBeCloseTo(0.82);
    expect(music.at(12.5)).toBeCloseTo(0.69);
    buses.dispose();
    buses.duck(0, 10);
    expect(music.at(13)).toBe(1);
  });

  it.each([-2, 5, NaN, Infinity])('treats %s as now for the start of an attack', (at) => {
    const { buses, music } = timeline();
    buses.duck(0, at, 2);
    expect(music.at(10)).toBe(1);
    expect(music.at(11)).toBeCloseTo(0.5);
  });

  it('jumps on bad lengths and never schedules an infinite end', () => {
    const { buses, music } = timeline();
    buses.duck(-1, 11, -1);
    buses.duck(NaN, 12, Infinity);
    buses.duck(0.6, 13, NaN);
    buses.duck(0.3, Number.MAX_VALUE, Number.MAX_VALUE);
    expect(music.at(11)).toBe(0);
    expect(music.at(12)).toBe(1);
    expect(music.at(13)).toBeCloseTo(0.6);
    expect(music.at(Number.MAX_VALUE)).toBeCloseTo(0.3);
  });
});
