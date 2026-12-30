import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FETCH_TIMEOUT_MS,
  createAudioLoader,
  type AudioFetchLike,
  type AudioManifestEntry,
} from './sprites';
import type { AudioBufferLike } from './synth';

const make = (over: Partial<AudioManifestEntry> = {}): AudioManifestEntry => ({
  id: 'coins',
  phase: 0,
  webm: 'assets/audio/sfx/coins.webm',
  m4a: 'assets/audio/sfx/coins.m4a',
  startSeconds: 0,
  durationSeconds: 0.05,
  ...over,
});
const coins = make();
const serviceBase = make({
  id: 'music/service/base',
  phase: 1,
  webm: 'assets/audio/music/service-base.webm',
  m4a: 'assets/audio/music/service-base.m4a',
  durationSeconds: 1.5,
});
const festivalLead = make({
  id: 'music/festival/lead',
  phase: 2,
  webm: 'assets/audio/music/festival-lead.webm',
  m4a: 'assets/audio/music/festival-lead.m4a',
  startSeconds: 0.1,
  durationSeconds: 0.5,
});

const buf = (duration = 0.2): AudioBufferLike => ({
  duration,
  getChannelData: () => new Float32Array(Math.max(1, Math.floor(duration * 100))),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const okRes = (byte = 1) => new Response(new Uint8Array([byte, 2, 3]), { status: 200 });

const notFound = () => new Response('missing', { status: 404 });

afterEach(() => {
  vi.useRealTimers();
});

describe('audio manifest validation', () => {
  it('rejects duplicate IDs (including malformed twins), bad shapes, negative offsets, and non-positive durations', async () => {
    const fetch = vi.fn<AudioFetchLike>(async () => okRes());
    const decode = vi.fn(async () => buf(1));
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [
        coins,
        make({ webm: 'assets/audio/sfx/coins-dup.webm' }),
        make({ id: 'meow' }),
        { ...make({ id: 'meow' }), extra: 1 } as unknown as AudioManifestEntry,
        make({ ...serviceBase, startSeconds: -0.1 }),
        make({ ...festivalLead, durationSeconds: 0 }),
        { ...make({ id: 'click' }), extra: 1 } as unknown as AudioManifestEntry,
        make({ id: 'boil', webm: '../boil.webm' }),
        make({ id: 'alias-bad' }),
      ],
    });
    await Promise.all([loader.loadPhase(0), loader.loadPhase(1), loader.loadPhase(2)]);
    expect(fetch).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
    expect(loader.snapshot()).toMatchObject({ pending: 0, loaded: 0, failed: 9 });
  });
});

describe('createAudioLoader behavior', () => {
  it('handles an empty manifest with zero fetches or failures', async () => {
    const fetch = vi.fn<AudioFetchLike>();
    const decode = vi.fn(async () => buf(1));
    const loader = createAudioLoader({ baseUrl: '/nyan-noodle/', fetch, decode, manifest: [] });
    await loader.loadPhase(0);
    await loader.loadPhase(1);
    await loader.loadPhase(2);
    expect(fetch).not.toHaveBeenCalled();
    expect(loader.get('coins')).toBeNull();
    expect(loader.snapshot()).toMatchObject({ pending: 0, loaded: 0, failed: 0 });
  });

  it('probes and reuses one WebM fetch/decode without extra throwaway requests', async () => {
    const decoded = buf(0.2);
    const fetch = vi.fn<AudioFetchLike>(async () => okRes(1));
    const decode = vi.fn(async () => decoded);
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    await loader.loadPhase(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/nyan-noodle/assets/audio/sfx/coins.webm', {
      signal: expect.any(AbortSignal),
    });
    expect(decode).toHaveBeenCalledTimes(1);
    expect(loader.get('coins')).toEqual({
      buffer: decoded,
      startSeconds: 0,
      durationSeconds: 0.05,
      format: 'webm',
    });
    expect(loader.snapshot()).toMatchObject({
      pending: 0,
      loaded: 1,
      failed: 0,
      webmFailed: 0,
      m4aFallbacks: 0,
      selectedFormats: { coins: 'webm' },
    });
  });

  it('falls back once to M4A when WebM fetch or decode fails', async () => {
    const m4aBuf = buf(0.2);
    const fetch = vi.fn<AudioFetchLike>(async (url: string) =>
      url.endsWith('.webm') ? notFound() : okRes(2),
    );
    const decode = vi.fn(async () => m4aBuf);
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    await loader.loadPhase(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(loader.get('coins')?.format).toBe('m4a');
    expect(loader.get('coins')?.buffer).toBe(m4aBuf);
    expect(loader.snapshot()).toMatchObject({
      loaded: 1,
      failed: 0,
      webmFailed: 1,
      m4aFailed: 0,
      m4aFallbacks: 1,
      selectedFormats: { coins: 'm4a' },
    });

    const fetch2 = vi.fn<AudioFetchLike>(async (url) => okRes(url.endsWith('.webm') ? 1 : 2));
    const decode2 = vi.fn(async (data: ArrayBuffer) => {
      if (new Uint8Array(data)[0] === 1) throw new Error('corrupt webm');
      return m4aBuf;
    });
    const loader2 = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch: fetch2,
      decode: decode2,
      manifest: [coins],
    });
    await loader2.loadPhase(0);
    expect(loader2.get('coins')?.format).toBe('m4a');
    expect(loader2.snapshot()).toMatchObject({
      loaded: 1,
      failed: 0,
      webmFailed: 1,
      decodeFailed: 1,
      m4aFallbacks: 1,
    });
  });

  it('handles both 404 without retrying or throwing', async () => {
    const fetch = vi.fn<AudioFetchLike>(async () => notFound());
    const decode = vi.fn(async () => buf(0.2));
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    await loader.loadPhase(0);
    await loader.loadPhase(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(decode).not.toHaveBeenCalled();
    expect(loader.get('coins')).toBeNull();
    expect(loader.snapshot()).toMatchObject({
      pending: 0,
      loaded: 0,
      failed: 1,
      webmFailed: 1,
      m4aFailed: 1,
    });
  });

  it('records decode rejection for both formats and returns fallback without throwing', async () => {
    const fetch = vi.fn<AudioFetchLike>(async () => okRes(9));
    const decode = vi.fn(async () => {
      throw new Error('EncodingError');
    });
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    await expect(loader.loadPhase(0)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(decode).toHaveBeenCalledTimes(2);
    expect(loader.get('coins')).toBeNull();
    expect(loader.snapshot()).toMatchObject({
      loaded: 0,
      failed: 1,
      decodeFailed: 2,
      webmFailed: 1,
      m4aFailed: 1,
    });
  });

  it('rejects slices past or at the buffer end (even within epsilon)', async () => {
    const fetch = vi.fn<AudioFetchLike>(async () => okRes(1));
    const decode = vi.fn(async () => buf(0.2));
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [
        { ...coins, durationSeconds: 1000 },
        make({ id: 'click', startSeconds: 0.2, durationSeconds: 1e-7 }),
      ],
    });
    await loader.loadPhase(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(loader.get('coins')).toBeNull();
    expect(loader.get('click')).toBeNull();
    expect(loader.snapshot()).toMatchObject({ loaded: 0, failed: 2, sliceFailed: 2 });
  });

  it('fetches and decodes a shared sprite URL once across cues and phases', async () => {
    const shared = buf(0.5);
    const fetch = vi.fn<AudioFetchLike>(async () => okRes(1));
    const decode = vi.fn(async () => shared);
    const sprite = { webm: 'assets/audio/sfx/core.webm', m4a: 'assets/audio/sfx/core.m4a' };
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [
        make({ id: 'coins', phase: 0, ...sprite, startSeconds: 0, durationSeconds: 0.05 }),
        make({ id: 'click', phase: 0, ...sprite, startSeconds: 0.1, durationSeconds: 0.05 }),
        make({ id: 'boil', phase: 1, ...sprite, startSeconds: 0.2, durationSeconds: 0.05 }),
      ],
    });
    await loader.loadPhase(0);
    await loader.loadPhase(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledTimes(1);
    expect(loader.get('coins')?.buffer).toBe(shared);
    expect(loader.get('click')?.buffer).toBe(shared);
    expect(loader.get('boil')?.buffer).toBe(shared);
  });

  it('caches shared failed sprite URLs without retrying per cue', async () => {
    const fetch = vi.fn<AudioFetchLike>(async () => notFound());
    const decode = vi.fn(async () => buf(0.2));
    const sprite = { webm: 'assets/audio/sfx/miss.webm', m4a: 'assets/audio/sfx/miss.m4a' };
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [make({ id: 'coins', ...sprite }), make({ id: 'click', ...sprite })],
    });
    await loader.loadPhase(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(loader.snapshot()).toMatchObject({ loaded: 0, failed: 2, webmFailed: 2, m4aFailed: 2 });
  });

  it('orders phase 1 after phase 0 settles and keeps phase 2 on explicit demand', async () => {
    const p0 = deferred<Response>();
    const urls: string[] = [];
    const fetch = vi.fn<AudioFetchLike>(async (url) => {
      urls.push(url);
      if (url.includes('coins')) return p0.promise;
      return okRes();
    });
    const decode = vi.fn(async () => buf(2));
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins, serviceBase, festivalLead],
    });
    await loader.loadPhase(1); // Before phase 0 starts -> does not load phase 1.
    expect(urls).toEqual([]);

    const load0 = loader.loadPhase(0);
    const load1 = loader.loadPhase(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(urls).toEqual(['/nyan-noodle/assets/audio/sfx/coins.webm']);
    p0.resolve(okRes());
    await Promise.all([load0, load1]);
    expect(urls).toEqual([
      '/nyan-noodle/assets/audio/sfx/coins.webm',
      '/nyan-noodle/assets/audio/music/service-base.webm',
    ]);
    await loader.loadPhase(2);
    expect(urls).toEqual([
      '/nyan-noodle/assets/audio/sfx/coins.webm',
      '/nyan-noodle/assets/audio/music/service-base.webm',
      '/nyan-noodle/assets/audio/music/festival-lead.webm',
    ]);
  });

  it('deduplicates concurrent phase calls to one fetch per entry/format', async () => {
    const pendingRes = deferred<Response>();
    const fetch = vi.fn<AudioFetchLike>(() => pendingRes.promise);
    const decode = vi.fn(async () => buf(0.2));
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    const a = loader.loadPhase(0);
    const b = loader.loadPhase(0);
    expect(a).toBe(b);
    pendingRes.resolve(okRes());
    await Promise.all([a, b]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledTimes(1);
  });

  it('aborts hung fetches after 10 s with AbortController and falls back cleanly', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const fetch = vi.fn<AudioFetchLike>((_url, init) => {
      signals.push(init!.signal!);
      return new Promise<Response>(() => {});
    });
    const decode = vi.fn(async () => buf(0.2));
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    const done = loader.loadPhase(0);
    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS);
    expect(signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS);
    expect(signals[1]?.aborted).toBe(true);
    await done;
    expect(loader.get('coins')).toBeNull();
    expect(loader.snapshot()).toMatchObject({
      pending: 0,
      loaded: 0,
      failed: 1,
      webmFailed: 1,
      m4aFailed: 1,
    });
  });

  it('aborts in-flight work on dispose and ignores late decode completion', async () => {
    const decodeWait = deferred<AudioBufferLike>();
    let captured: AbortSignal | undefined;
    const fetch = vi.fn<AudioFetchLike>(async (_url, init) => {
      captured = init?.signal;
      return okRes();
    });
    const decode = vi.fn(() => decodeWait.promise);
    const loader = createAudioLoader({
      baseUrl: '/nyan-noodle/',
      fetch,
      decode,
      manifest: [coins],
    });
    const load = loader.loadPhase(0);
    await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    loader.dispose();
    expect(captured?.aborted).toBe(true);
    expect(loader.snapshot()).toMatchObject({ pending: 0, loaded: 0, disposed: true });
    decodeWait.resolve(buf(0.2));
    await load;
    expect(loader.get('coins')).toBeNull();
    expect(loader.snapshot()).toMatchObject({ pending: 0, loaded: 0, disposed: true });
  });
});
