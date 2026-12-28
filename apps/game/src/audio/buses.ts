/**
 * Five-bus audio graph (section 1 of NN-S1). Four input gains (music, ambience, sfx, voice)
 * feed one dynamics compressor guard and a single master gain that feeds the destination.
 * Master gain is applied exactly once, at the master stage: the public effective gain
 * helpers keep the same product shape as `channelGain` in `volume.ts`.
 */
import type { GainLike } from './synth';
import {
  COMPRESSOR_SETTINGS,
  supportsCompressor,
  type CompressorNodeLike,
  type NativeAudioContextLike,
} from './runtimeTypes';

export interface BusLevels {
  readonly master: number;
  readonly music: number;
  readonly sfx: number;
  readonly muted: boolean;
}

export interface BusSnapshot {
  readonly master: number;
  readonly music: number;
  readonly ambience: number;
  readonly sfx: number;
  readonly voice: number;
  readonly disposed: boolean;
  readonly compressor: {
    readonly thresholdDb: number;
    readonly kneeDb: number;
    readonly ratio: number;
    readonly attackSeconds: number;
    readonly releaseSeconds: number;
  };
}

export interface AudioBuses {
  readonly music: GainLike;
  readonly ambience: GainLike;
  readonly sfx: GainLike;
  readonly voice: GainLike;
  readonly master: GainLike;
  configure(levels: BusLevels): void;
  /** Set the music/ambience duck gains (0..1); routed before the compressor. */
  duck(gain: number, atSeconds?: number, rampSeconds?: number): void;
  dispose(): void;
  snapshot(): BusSnapshot;
}

export const AMBIENCE_SCALE = 0.85;
export const VOICE_SCALE = 0.9;
export const DEFAULT_LEVELS: BusLevels = { master: 1, music: 1, sfx: 1, muted: false };

function clamp01(value: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/** Pure per-bus values; master is `muted ? 0 : master` and scales the single master stage. */
export function busLevels(levels: BusLevels): {
  master: number;
  music: number;
  ambience: number;
  sfx: number;
  voice: number;
} {
  const master = clamp01(levels.master, 0);
  const music = clamp01(levels.music, 0);
  const sfx = clamp01(levels.sfx, 0);
  return {
    master: levels.muted ? 0 : master,
    music,
    ambience: music * AMBIENCE_SCALE,
    sfx,
    voice: sfx * VOICE_SCALE,
  };
}

/**
 * Build the five-bus graph on an existing context. Requires a compressor-capable context;
 * callers fall back to the classic two-bus path when `supportsCompressor` is false.
 */
export function createAudioBuses(ctx: unknown): AudioBuses {
  const native = ctx as NativeAudioContextLike;
  if (!native || !supportsCompressor(native)) {
    throw new Error('AudioContext does not support dynamics compression');
  }
  const music = native.createGain();
  const ambience = native.createGain();
  const sfx = native.createGain();
  const voice = native.createGain();
  const master = native.createGain();
  const compressor: CompressorNodeLike = native.createDynamicsCompressor();
  const musicDuck = native.createGain();
  const ambienceDuck = native.createGain();

  compressor.threshold.value = COMPRESSOR_SETTINGS.thresholdDb;
  compressor.knee.value = COMPRESSOR_SETTINGS.kneeDb;
  compressor.ratio.value = COMPRESSOR_SETTINGS.ratio;
  compressor.attack.value = COMPRESSOR_SETTINGS.attackSeconds;
  compressor.release.value = COMPRESSOR_SETTINGS.releaseSeconds;

  music.connect(musicDuck);
  ambience.connect(ambienceDuck);
  musicDuck.connect(compressor);
  ambienceDuck.connect(compressor);
  sfx.connect(compressor);
  voice.connect(compressor);
  compressor.connect(master);
  master.connect(native.destination);

  let current = busLevels(DEFAULT_LEVELS);
  let disposed = false;
  const now = (): number =>
    typeof native.currentTime === 'number' && Number.isFinite(native.currentTime)
      ? native.currentTime
      : 0;

  const set = (gain: GainLike, value: number, at?: number, ramp?: number): void => {
    const t = at ?? now();
    if (ramp !== undefined && Number.isFinite(ramp) && ramp > 0) {
      gain.gain.linearRampToValueAtTime(value, t + ramp);
    } else {
      gain.gain.setValueAtTime(value, t);
    }
  };

  const configure = (levels: BusLevels): void => {
    if (disposed) return;
    current = busLevels(levels);
    const t = now();
    set(master, current.master, t);
    set(music, current.music, t);
    set(ambience, current.ambience, t);
    set(sfx, current.sfx, t);
    set(voice, current.voice, t);
  };

  configure(DEFAULT_LEVELS);

  const duck = (gain: number, atSeconds?: number, rampSeconds?: number): void => {
    if (disposed) return;
    set(musicDuck, clamp01(gain, 1), atSeconds, rampSeconds);
    set(ambienceDuck, clamp01(gain, 1), atSeconds, rampSeconds);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const node of [
      music,
      ambience,
      sfx,
      voice,
      musicDuck,
      ambienceDuck,
      compressor,
      master,
    ] as unknown as Array<{ disconnect(): void }>) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected by the graph owner.
      }
    }
  };

  const snapshot = (): BusSnapshot => ({
    ...current,
    disposed,
    compressor: { ...COMPRESSOR_SETTINGS },
  });

  return { music, ambience, sfx, voice, master, configure, duck, dispose, snapshot };
}
