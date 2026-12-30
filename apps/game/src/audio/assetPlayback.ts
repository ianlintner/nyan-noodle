/**
 * Cue playback helper that selects a validated loaded buffer slice when
 * available and otherwise falls back once to the existing synth implementation.
 * Uses the exact same `PreparedCue` contract and voice limiter for both paths.
 */
import {
  prepareSfx,
  type AudioContextLike,
  type BufferSourceLike,
  type GainLike,
  type PreparedCue,
  type SfxName,
} from './synth';
import { SLICE_EPS } from './sprites';
import { disconnectNodes, setOnEnded } from './runtimeTypes';

export interface PlayableAudioSlice {
  readonly buffer: { readonly duration: number };
  readonly startSeconds: number;
  readonly durationSeconds: number;
}

export interface AssetSliceLookup {
  get(id: string): PlayableAudioSlice | null;
}

type SliceBufferSource = BufferSourceLike & {
  start(when: number, offset: number, duration: number): void;
};

/** True when a decoded slice is finite, positive and fits within its buffer. */
export function isPlayableSlice(
  slice: PlayableAudioSlice | null | undefined,
): slice is PlayableAudioSlice {
  if (!slice || !slice.buffer) return false;
  const total = slice.buffer.duration;
  return (
    Number.isFinite(total) &&
    total > 0 &&
    Number.isFinite(slice.startSeconds) &&
    slice.startSeconds >= 0 &&
    slice.startSeconds < total &&
    Number.isFinite(slice.durationSeconds) &&
    slice.durationSeconds > 0 &&
    slice.startSeconds + slice.durationSeconds <= total + SLICE_EPS &&
    Math.min(slice.durationSeconds, total - slice.startSeconds) > 0
  );
}

/**
 * Prepare one cue handle: either a single decoded buffer slice or a single
 * synth fallback. Never double-plays; unknown or failed cues use the synth.
 */
export function prepareAssetCue(
  ctx: AudioContextLike,
  bus: GainLike,
  name: SfxName,
  lookup: AssetSliceLookup | null | undefined,
  now = ctx.currentTime,
  onFallback?: (name: SfxName) => void,
  onStartError?: (name: SfxName) => void,
): PreparedCue {
  const slice = lookup?.get(name) ?? null;
  if (!isPlayableSlice(slice) || !Number.isFinite(now) || now < 0) {
    onFallback?.(name);
    return prepareSfx(ctx, bus, name, now);
  }

  const offset = slice.startSeconds;
  const playDuration = Math.min(slice.durationSeconds, slice.buffer.duration - offset);
  if (!(Number.isFinite(playDuration) && playDuration > 0)) {
    onFallback?.(name);
    return prepareSfx(ctx, bus, name, now);
  }
  let source: SliceBufferSource | null = null;
  try {
    source = ctx.createBufferSource() as SliceBufferSource;
    source.buffer = slice.buffer as BufferSourceLike['buffer'];
    source.loop = false;
    source.connect(bus);
  } catch {
    if (source) disconnectNodes([source]);
    onFallback?.(name);
    return prepareSfx(ctx, bus, name, now);
  }

  const node = source;
  let released = false;
  let activated = false;
  let fallback: PreparedCue | null = null;
  let finish!: () => void;
  const ended = new Promise<void>((resolve) => {
    finish = resolve;
  });

  function releaseNode(): void {
    setOnEnded(node, null);
    disconnectNodes([node]);
  }

  function release(): void {
    if (released) return;
    released = true;
    releaseNode();
    finish();
  }

  function stop(): void {
    if (released) return;
    if (fallback) {
      released = true;
      try {
        fallback.stop();
      } catch {
        // Already ended or stopped.
      }
      finish();
      return;
    }
    if (activated) {
      try {
        node.stop(ctx.currentTime);
      } catch {
        // Already ended or stopped.
      }
    }
    release();
  }

  function activate(): void {
    if (released || activated) return;
    activated = true;
    try {
      node.start(now, offset, playDuration);
    } catch (error) {
      releaseNode();
      if (onStartError) {
        released = true;
        finish();
        onStartError(name);
        throw error;
      }
      onFallback?.(name);
      let fb: PreparedCue | null = null;
      try {
        fb = prepareSfx(ctx, bus, name, now);
        fallback = fb;
        fb.activate();
      } catch (error) {
        released = true;
        try {
          fb?.stop();
        } catch {
          // Ignore cleanup error on failed fallback.
        }
        finish();
        throw error;
      }
      void fb.ended.then(
        () => ((released = true), finish()),
        () => ((released = true), finish()),
      );
    }
  }

  setOnEnded(node, release);
  return {
    get endTime(): number {
      return fallback ? fallback.endTime : now + playDuration;
    },
    ended,
    stop,
    activate,
  };
}

export type DuckParam = GainLike['gain'] & { cancelScheduledValues?(time: number): void };
type Ramp = { from: number; to: number; start: number; end: number };
const rampAt = (r: Ramp | undefined, t: number) =>
  !r
    ? 1
    : t >= r.end
      ? r.to
      : t <= r.start
        ? r.from
        : r.from + ((t - r.start) / (r.end - r.start)) * (r.to - r.from);

/** Scaled linear duck envelope used by the classic fallback buses. */
export function scaledEnvelope(param: DuckParam) {
  const ramps: Ramp[] = [];
  const apply = (now: number, start: number, end: number, to: number, scale: number) => {
    while (ramps.length > 1 && ramps[1]!.start < now) ramps.shift();
    while (ramps.length && ramps.at(-1)!.start > start) ramps.pop();
    const from = rampAt(ramps.at(-1), start);
    if (ramps.at(-1)?.start === start) ramps.pop();
    param.cancelScheduledValues?.(start);
    const prior = ramps.at(-1);
    if (prior && prior.end >= start) {
      prior.to = rampAt(prior, start);
      prior.end = start;
      param.linearRampToValueAtTime(prior.to * scale, start);
    }
    if (end > start) {
      param.setValueAtTime(from * scale, start);
      param.linearRampToValueAtTime(to * scale, end);
    } else param.setValueAtTime(to * scale, start);
    ramps.push({ from, to, start, end });
  };
  const rescale = (now: number, scale: number) => {
    if (!ramps.length) return param.setValueAtTime(scale, now);
    while (ramps.length > 1 && ramps[1]!.start <= now) ramps.shift();
    param.cancelScheduledValues?.(now);
    param.setValueAtTime(rampAt(ramps[0], now) * scale, now);
    for (const r of ramps) {
      if (r.end <= now) continue;
      if (r.start > now) param.setValueAtTime(r.from * scale, r.start);
      param.linearRampToValueAtTime(r.to * scale, r.end);
    }
  };
  return { apply, rescale };
}
