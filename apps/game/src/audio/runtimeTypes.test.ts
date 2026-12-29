import { describe, expect, it, vi } from 'vitest';
import {
  COMPRESSOR_SETTINGS,
  disconnectNodes,
  hasCompressorSupport,
  readContextState,
  setOnEnded,
  supportsCompressor,
  supportsDecode,
  suspendContext,
  type CompressorNodeLike,
  type NativeAudioContextLike,
} from './runtimeTypes';
import type { AudioContextLike } from './synth';

function minimalContext(): AudioContextLike {
  return {
    currentTime: 0,
    sampleRate: 44100,
    destination: { connect(): void {}, disconnect(): void {} },
    createGain: () => ({
      gain: { value: 1, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} },
      connect(): void {},
      disconnect(): void {},
    }),
    createOscillator: () => ({
      type: 'sine',
      frequency: { value: 0, setValueAtTime(): void {}, linearRampToValueAtTime(): void {} },
      connect(): void {},
      disconnect(): void {},
      start(): void {},
      stop(): void {},
    }),
    createBufferSource: () => ({
      buffer: null,
      loop: false,
      connect(): void {},
      disconnect(): void {},
      start(): void {},
      stop(): void {},
    }),
    createBuffer: (_channels, length, sampleRate) => ({
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    resume: async () => undefined,
  };
}

function compressorNode(): CompressorNodeLike {
  const param = () => ({
    value: 0,
    setValueAtTime(): void {},
    linearRampToValueAtTime(): void {},
  });
  return {
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param(),
    connect(): void {},
    disconnect(): void {},
  };
}

function nativeContext(): NativeAudioContextLike {
  return {
    ...minimalContext(),
    state: 'suspended',
    suspend: vi.fn(async () => undefined),
    decodeAudioData: vi.fn(async () => ({
      duration: 0.05,
      getChannelData: () => new Float32Array(0),
    })),
    createDynamicsCompressor: () => compressorNode(),
  };
}

describe('runtimeTypes', () => {
  it('pins the compressor dynamics guard values from the contract', () => {
    expect(COMPRESSOR_SETTINGS).toEqual({
      thresholdDb: -3,
      kneeDb: 6,
      ratio: 4,
      attackSeconds: 0.003,
      releaseSeconds: 0.25,
    });
  });

  it('keeps old fake contexts valid and picks the synth path without a compressor', () => {
    const old = minimalContext();
    expect(hasCompressorSupport(old)).toBe(false);
    expect(supportsCompressor(old)).toBe(false);
    expect(supportsDecode(old)).toBe(false);
    const native = nativeContext();
    expect(hasCompressorSupport(native)).toBe(true);
    expect(supportsCompressor(native)).toBe(true);
    expect(supportsDecode(native)).toBe(true);
  });

  it('reads context state with safe fallbacks', () => {
    expect(readContextState(null)).toBe('uninitialized');
    expect(readContextState(minimalContext())).toBe('unavailable');
    expect(readContextState({ ...minimalContext(), state: 'suspended' } as AudioContextLike)).toBe(
      'suspended',
    );
    expect(readContextState({ ...minimalContext(), state: 'running' } as AudioContextLike)).toBe(
      'running',
    );
    expect(readContextState({ ...minimalContext(), state: 'closed' } as AudioContextLike)).toBe(
      'closed',
    );
    expect(
      readContextState({ ...minimalContext(), state: 'interrupted' } as AudioContextLike),
    ).toBe('interrupted');
    expect(readContextState({ ...minimalContext(), state: 'weird' } as AudioContextLike)).toBe(
      'unavailable',
    );
  });

  it('suspends only when supported and swallows rejections', async () => {
    const old = minimalContext();
    expect(suspendContext(old)).toBe(false);
    expect(suspendContext(null)).toBe(false);
    const native = nativeContext();
    expect(suspendContext(native)).toBe(true);
    expect(native.suspend).toHaveBeenCalledTimes(1);
    const rejecting = {
      ...nativeContext(),
      suspend: vi.fn(() => Promise.reject(new Error('nope'))),
    };
    expect(suspendContext(rejecting)).toBe(true);
    await Promise.resolve();
    const throwing = {
      ...nativeContext(),
      suspend: vi.fn(() => {
        throw new Error('sync');
      }),
    };
    expect(suspendContext(throwing)).toBe(false);
  });

  it('detaches remaining nodes if a disconnect fails', () => {
    const ctx = minimalContext();
    const node = ctx.createGain();
    const next = ctx.createGain();
    vi.spyOn(node, 'disconnect').mockImplementation(() => {
      throw new Error('detached');
    });
    const disconnect = vi.spyOn(next, 'disconnect');
    disconnectNodes([node, next]);
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('assigns optional ended callbacks without requiring them on old sources', () => {
    const plain = {};
    const handler = vi.fn();
    expect(setOnEnded(plain, handler)).toBe(true);
    expect((plain as { onended?: (() => void) | null }).onended).toBe(handler);
    expect(setOnEnded(plain, null)).toBe(true);
    expect(setOnEnded(null, handler)).toBe(false);
    expect(setOnEnded(Object.freeze({}), handler)).toBe(false);
    expect(setOnEnded('nope', handler)).toBe(false);
  });
});
