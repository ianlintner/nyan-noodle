/**
 * Five-bus audio graph (section 1 of NN-S1). Four input gains (music, ambience, sfx, voice)
 * feed one dynamics compressor guard and a single master gain that feeds the destination.
 * Master gain is applied exactly once, at the master stage: the public effective gain
 * helpers keep the same product shape as `channelGain` in `volume.ts`.
 */
import type { AudioNodeLike, GainLike } from './synth';
import {
  COMPRESSOR_SETTINGS,
  supportsCompressor,
  disconnectNodes,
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
  /**
   * Omit target to schedule both. Each bus has its own envelope. With cancelScheduledValues,
   * a replacement preserves the curve up to its start and supersedes all later events.
   * Without it, use non-overlapping ramps in order: old endpoints can still take effect.
   */
  duck(gain: number, atSeconds?: number, rampSeconds?: number, target?: 'music' | 'ambience'): void;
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

interface Ramp {
  from: number;
  to: number;
  start: number;
  end: number;
}

function valueAt(ramp: Ramp | undefined, time: number): number {
  if (!ramp) return 1;
  if (time >= ramp.end) return ramp.to;
  const progress = (time - ramp.start) / (ramp.end - ramp.start);
  return ramp.from + progress * (ramp.to - ramp.from);
}

type DuckParam = GainLike['gain'] & { cancelScheduledValues?(time: number): void };

/** AudioParam.value is the value now, not necessarily the value at a future edit. */
function envelope(param: DuckParam) {
  // Keep the current ramp and any queued lookahead: a release can be scheduled
  // before a later call interrupts its attack. Discard superseded and elapsed history.
  const ramps: Ramp[] = [];
  return (now: number, start: number, end: number, to: number): void => {
    // At an exact boundary the preceding endpoint can still be cancelled below.
    while (ramps.length > 1 && ramps[1]!.start < now) ramps.shift();
    while (ramps.length && ramps.at(-1)!.start > start) ramps.pop();
    const from = valueAt(ramps.at(-1), start);
    if (ramps.at(-1)?.start === start) ramps.pop();

    param.cancelScheduledValues?.(start);
    const prior = ramps.at(-1);
    if (prior && prior.end >= start) {
      // Cancellation removes the old endpoint, including one exactly at start.
      // Put back the prefix as a ramp, not a set that would erase its slope.
      prior.to = valueAt(prior, start);
      prior.end = start;
      param.linearRampToValueAtTime(prior.to, start);
    }
    if (end > start) {
      param.setValueAtTime(from, start);
      param.linearRampToValueAtTime(to, end);
    } else {
      param.setValueAtTime(to, start);
    }
    ramps.push({ from, to, start, end });
  };
}

/** Build transactionally: even a failed parameter write or connect leaves no live edges. */
export function createAudioBuses(ctx: NativeAudioContextLike, levels = DEFAULT_LEVELS): AudioBuses {
  if (!ctx || !supportsCompressor(ctx)) {
    throw new Error('AudioContext does not support dynamics compression');
  }
  const nodes: AudioNodeLike[] = [];
  function own<T extends AudioNodeLike>(node: T): T {
    nodes.push(node);
    return node;
  }
  let disposed = false;
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    disconnectNodes(nodes);
  }
  function now(): number {
    const t = ctx.currentTime;
    return Number.isFinite(t) && t >= 0 ? t : 0;
  }

  try {
    const music = own(ctx.createGain());
    const ambience = own(ctx.createGain());
    const sfx = own(ctx.createGain());
    const voice = own(ctx.createGain());
    const master = own(ctx.createGain());
    const compressor = own(ctx.createDynamicsCompressor());
    const musicDuck = own(ctx.createGain());
    const ambienceDuck = own(ctx.createGain());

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
    master.connect(ctx.destination);

    let current: ReturnType<typeof busLevels>;
    function configure(next: BusLevels): void {
      if (disposed) return;
      current = busLevels(next);
      const t = now();
      master.gain.setValueAtTime(current.master, t);
      music.gain.setValueAtTime(current.music, t);
      ambience.gain.setValueAtTime(current.ambience, t);
      sfx.gain.setValueAtTime(current.sfx, t);
      voice.gain.setValueAtTime(current.voice, t);
    }
    configure(levels);

    const duckMusic = envelope(musicDuck.gain);
    const duckAmbience = envelope(ambienceDuck.gain);
    const duck: AudioBuses['duck'] = (gain, atSeconds, rampSeconds = 0, target) => {
      if (disposed) return;
      const t = now();
      const start =
        atSeconds !== undefined && Number.isFinite(atSeconds) && atSeconds > t ? atSeconds : t;
      const end =
        rampSeconds > 0 && Number.isFinite(start + rampSeconds) ? start + rampSeconds : start;
      const to = clamp01(gain, 1);
      if (target !== 'ambience') duckMusic(t, start, end, to);
      if (target !== 'music') duckAmbience(t, start, end, to);
    };
    const snapshot = (): BusSnapshot => ({
      ...current,
      disposed,
      compressor: { ...COMPRESSOR_SETTINGS },
    });
    return { music, ambience, sfx, voice, master, configure, duck, dispose, snapshot };
  } catch (error) {
    dispose();
    throw error;
  }
}
