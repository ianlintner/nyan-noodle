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
    Number.isFinite(slice.durationSeconds) &&
    slice.durationSeconds > 0 &&
    slice.startSeconds + slice.durationSeconds <= total + SLICE_EPS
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
): PreparedCue {
  const slice = lookup?.get(name) ?? null;
  if (!isPlayableSlice(slice) || !Number.isFinite(now) || now < 0) {
    onFallback?.(name);
    return prepareSfx(ctx, bus, name, now);
  }

  const offset = slice.startSeconds;
  const playDuration = Math.min(slice.durationSeconds, slice.buffer.duration - offset);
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
  let finish!: () => void;
  const ended = new Promise<void>((resolve) => {
    finish = resolve;
  });

  function release(): void {
    if (released) return;
    released = true;
    setOnEnded(node, null);
    disconnectNodes([node]);
    finish();
  }

  function stop(): void {
    if (released) return;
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
      release();
      throw error;
    }
  }

  setOnEnded(node, release);
  return { endTime: now + playDuration, ended, stop, activate };
}
