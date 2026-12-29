/**
 * Structural native extensions for the audio runtime. Existing fake contexts only implement
 * the minimal `AudioContextLike` surface (see `synth.ts`); every capability here is optional so
 * old mocks and old manager callers stay valid. When a capability is missing the runtime
 * selects the existing synth path instead of throwing or creating another context.
 */
import type { AudioBufferLike, AudioContextLike, AudioNodeLike, GainLike } from './synth';

/** Standard compressor ratio/attack/release parameters with both scheduling methods. */
export interface CompressorParamLike {
  value: number;
  setValueAtTime(value: number, when: number): void;
  linearRampToValueAtTime(value: number, when: number): void;
}

export interface CompressorNodeLike extends AudioNodeLike {
  readonly threshold: CompressorParamLike;
  readonly knee: CompressorParamLike;
  readonly ratio: CompressorParamLike;
  readonly attack: CompressorParamLike;
  readonly release: CompressorParamLike;
}

export type ContextState = 'suspended' | 'running' | 'closed' | 'interrupted';

/** Browser lifecycle surface exposed by a real AudioContext. */
export interface ContextLifecycleLike {
  readonly state?: ContextState | string;
  suspend?(): Promise<void>;
}

/** Buffer decoding capability used by the staged loader (section 4). */
export interface DecodeSupportLike {
  decodeAudioData?(data: ArrayBuffer): Promise<AudioBufferLike>;
}

/** Sources that report end-of-playback; older fakes simply omit it. */
export interface EndedSourceLike {
  onended?: ((event?: unknown) => void) | null;
}

/** Optional compressor constructor on the context. */
export interface CompressorSupportLike {
  createDynamicsCompressor?(): CompressorNodeLike;
}

export type NativeAudioContextLike = AudioContextLike &
  CompressorSupportLike &
  ContextLifecycleLike &
  DecodeSupportLike;

/** Compressor parameter values for the five-bus dynamics guard (section 1). */
export const COMPRESSOR_SETTINGS = {
  thresholdDb: -3,
  kneeDb: 6,
  ratio: 4,
  attackSeconds: 0.003,
  releaseSeconds: 0.25,
} as const;

/** True when the context can host the five-bus graph (needs a compressor node). */
export function supportsCompressor(
  ctx: AudioContextLike,
): ctx is AudioContextLike & Required<CompressorSupportLike> {
  return (
    typeof (ctx as Partial<CompressorSupportLike>).createDynamicsCompressor === 'function' &&
    typeof ctx.createGain === 'function'
  );
}

/** True when the context can host the five-bus graph (compressor node available). */
export function hasCompressorSupport(ctx: AudioContextLike): boolean {
  return supportsCompressor(ctx);
}

/** Safe read of the native context state; unknown/absent collapses to `unavailable`. */
export function readContextState(
  ctx: AudioContextLike | null,
): 'uninitialized' | 'running' | 'suspended' | 'interrupted' | 'closed' | 'unavailable' {
  if (!ctx) return 'uninitialized';
  const state = (ctx as NativeAudioContextLike).state;
  if (state === 'running' || state === 'suspended' || state === 'closed') return state;
  if (state === 'interrupted') return 'interrupted';
  return 'unavailable';
}

/** Request a suspend only when the context exposes it; failures are swallowed. */
export function suspendContext(ctx: AudioContextLike | null): boolean {
  const suspend = (ctx as NativeAudioContextLike | null)?.suspend;
  if (typeof suspend !== 'function') return false;
  try {
    void Promise.resolve(suspend.call(ctx)).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

/** Disconnect every owned node even if one has already been detached. */
export function disconnectNodes(nodes: Iterable<AudioNodeLike>): void {
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // A single failed disconnect must not strand the remaining nodes.
    }
  }
}

/** Structural guard for optional ended callbacks on live sources. */
export function setOnEnded(source: unknown, handler: (() => void) | null): boolean {
  if (typeof source !== 'object' || source === null) return false;
  try {
    (source as EndedSourceLike).onended = handler;
    return true;
  } catch {
    return false;
  }
}

/** True when decodeAudioData is available (loader path), otherwise synth fallback. */
export function supportsDecode(ctx: AudioContextLike): ctx is AudioContextLike & {
  decodeAudioData(data: ArrayBuffer): Promise<AudioBufferLike>;
} {
  return typeof (ctx as DecodeSupportLike).decodeAudioData === 'function';
}

export type { AudioNodeLike, GainLike, AudioBufferLike };
