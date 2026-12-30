/**
 * Staged dual-format audio loader (NN-S1 section 4).
 * Validates manifest entries before any fetch, deduplicates concurrent loads per
 * entry/format, enforces a 10 s AbortController timeout, probes WebM first with
 * one M4A fallback, and ignores late completions after dispose.
 */
import type { AudioBufferLike } from './synth';
import {
  SLICE_EPS,
  isValidAssetId,
  isValidAssetPath,
  isValidEntry,
  resolveAssetUrl,
  sliceFits,
  type AudioManifestEntry,
  type AudioPhase,
} from './assets';

export {
  SLICE_EPS,
  isValidAssetId,
  isValidAssetPath,
  resolveAssetUrl,
  type AudioManifestEntry,
  type AudioPhase,
};
export type AudioFormat = 'webm' | 'm4a';
export interface LoadedAudioSlice {
  readonly buffer: AudioBufferLike;
  readonly startSeconds: number;
  readonly durationSeconds: number;
  readonly format: AudioFormat;
}
export type AudioFetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;
export type AudioDecodeLike = (data: ArrayBuffer) => Promise<AudioBufferLike>;
export interface AudioLoaderOptions {
  readonly baseUrl: string;
  readonly fetch?: AudioFetchLike;
  readonly decode?: AudioDecodeLike | null;
  readonly manifest: readonly AudioManifestEntry[];
}
export interface AudioLoaderSnapshot {
  readonly pending: number;
  readonly loaded: number;
  readonly failed: number;
  readonly webmFailed: number;
  readonly m4aFailed: number;
  readonly decodeFailed: number;
  readonly sliceFailed: number;
  readonly m4aFallbacks: number;
  readonly selectedFormats: Readonly<Record<string, AudioFormat>>;
  readonly disposed: boolean;
}
export interface AudioLoader {
  loadPhase(phase: AudioPhase): Promise<void>;
  get(id: string): LoadedAudioSlice | null;
  hasEntry(id: string): boolean;
  hasMusicEntries(): boolean;
  demand(idOrPrefix: string): void;
  dispose(): void;
  snapshot(): AudioLoaderSnapshot;
}

export const FETCH_TIMEOUT_MS = 10_000;

export const emptyLoaderSnapshot = (disposed = false): AudioLoaderSnapshot => ({
  pending: 0,
  loaded: 0,
  failed: 0,
  webmFailed: 0,
  m4aFailed: 0,
  decodeFailed: 0,
  sliceFailed: 0,
  m4aFallbacks: 0,
  selectedFormats: {},
  disposed,
});

function abortRace<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('aborted'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => (signal.removeEventListener('abort', onAbort), resolve(v)),
      (err) => (signal.removeEventListener('abort', onAbort), reject(err)),
    );
  });
}

type Outcome =
  { kind: 'ok'; buffer: AudioBufferLike } | { kind: 'fetch-error' | 'decode-error' | 'aborted' };

/** Create a staged dual-format loader bound to a single runtime/scene lifetime. */
export function createAudioLoader(options: AudioLoaderOptions): AudioLoader {
  const { baseUrl, manifest } = options;
  const fetchFn = options.fetch ?? (globalThis.fetch ? globalThis.fetch.bind(globalThis) : null);
  const decodeFn = typeof options.decode === 'function' ? options.decode : null;
  let disposed = false;
  let pending = 0;
  let failed = 0;
  let webmFailed = 0;
  let m4aFailed = 0;
  let decodeFailed = 0;
  let sliceFailed = 0;
  let m4aFallbacks = 0;

  const byPhase: Record<AudioPhase, AudioManifestEntry[]> = { 0: [], 1: [], 2: [] };
  const validIds = new Set<string>();
  const urls = new Map<string, Record<AudioFormat, string>>();
  const counts = new Map<string, number>();
  for (const raw of manifest) {
    const id = typeof raw === 'object' && raw !== null ? (raw as { id?: unknown }).id : undefined;
    if (typeof id === 'string') counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const raw of manifest) {
    if (!isValidEntry(raw) || (counts.get(raw.id) ?? 0) > 1) {
      failed++;
      continue;
    }
    const webm = resolveAssetUrl(baseUrl, raw.webm);
    const m4a = resolveAssetUrl(baseUrl, raw.m4a);
    if (!webm || !m4a) {
      failed++;
      continue;
    }
    byPhase[raw.phase].push({ ...raw });
    validIds.add(raw.id);
    urls.set(raw.id, { webm, m4a });
  }

  const loaded = new Map<string, LoadedAudioSlice>();
  const selected = new Map<string, AudioFormat>();
  const decodedByUrl = new Map<string, AudioBufferLike>();
  const failedUrls = new Map<string, 'fetch-error' | 'decode-error'>();
  const inFlightEntry = new Map<string, Promise<LoadedAudioSlice | null>>();
  const inFlightUrl = new Map<string, Promise<Outcome>>();
  const settled = new Set<string>();
  const controllers = new Set<AbortController>();
  const phasePromises = new Map<AudioPhase, Promise<void>>();
  let p0Started = false;
  let p0Settled = byPhase[0].length === 0;
  let p0Promise: Promise<void> | null = null;
  let p1Chain: Promise<void> | null = null;
  let hasMusic = [...validIds].some((id) => id.startsWith('music/'));

  function fetchUrl(url: string): Promise<Outcome> {
    if (disposed || !fetchFn || !decodeFn)
      return Promise.resolve({ kind: disposed ? 'aborted' : 'fetch-error' });
    const cached = decodedByUrl.get(url);
    if (cached) return Promise.resolve({ kind: 'ok', buffer: cached });
    const prevFail = failedUrls.get(url);
    if (prevFail) return Promise.resolve({ kind: prevFail });
    const existing = inFlightUrl.get(url);
    if (existing) return existing;
    const promise = (async (): Promise<Outcome> => {
      const ac = new AbortController();
      controllers.add(ac);
      const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
      const off = () => disposed || ac.signal.aborted;
      const fail = (kind: 'fetch-error' | 'decode-error' | 'aborted'): Outcome => {
        if (!disposed && kind !== 'aborted') failedUrls.set(url, kind);
        return { kind };
      };
      try {
        const res = await abortRace(
          Promise.resolve().then(() => fetchFn(url, { signal: ac.signal })),
          ac.signal,
        );
        if (off()) return { kind: 'aborted' };
        if (!res?.ok) return fail('fetch-error');
        const bytes = await abortRace(res.arrayBuffer(), ac.signal);
        if (off()) return { kind: 'aborted' };
        let buffer: AudioBufferLike;
        try {
          buffer = await abortRace(decodeFn(bytes), ac.signal);
        } catch {
          return fail(off() ? 'aborted' : 'decode-error');
        }
        if (off()) return { kind: 'aborted' };
        const ok =
          buffer &&
          typeof buffer.duration === 'number' &&
          Number.isFinite(buffer.duration) &&
          buffer.duration > 0;
        if (!ok) return fail('decode-error');
        decodedByUrl.set(url, buffer);
        return { kind: 'ok', buffer };
      } catch {
        return fail(off() ? 'aborted' : 'fetch-error');
      } finally {
        clearTimeout(timer);
        controllers.delete(ac);
        inFlightUrl.delete(url);
      }
    })();
    inFlightUrl.set(url, promise);
    return promise;
  }

  function recordFail(fmt: AudioFormat, kind: 'fetch-error' | 'decode-error' | 'aborted'): void {
    if (disposed) return;
    if (fmt === 'webm') webmFailed++;
    else m4aFailed++;
    if (kind === 'decode-error') decodeFailed++;
  }

  function commit(e: AudioManifestEntry, buffer: AudioBufferLike, format: AudioFormat) {
    if (!sliceFits(buffer, e)) {
      sliceFailed++;
      failed++;
      return null;
    }
    const slice: LoadedAudioSlice = {
      buffer,
      startSeconds: e.startSeconds,
      durationSeconds: e.durationSeconds,
      format,
    };
    loaded.set(e.id, slice);
    selected.set(e.id, format);
    if (format === 'm4a') m4aFallbacks++;
    return slice;
  }

  function loadEntry(e: AudioManifestEntry): Promise<LoadedAudioSlice | null> {
    if (disposed) return Promise.resolve(null);
    const cached = loaded.get(e.id);
    if (cached) return Promise.resolve(cached);
    if (settled.has(e.id)) return Promise.resolve(null);
    const active = inFlightEntry.get(e.id);
    if (active) return active;
    pending++;
    const promise = (async (): Promise<LoadedAudioSlice | null> => {
      try {
        if (disposed) return null;
        const pair = urls.get(e.id);
        if (!fetchFn || !decodeFn || !pair) return (failed++, null);
        const webm = await fetchUrl(pair.webm);
        if (disposed) return null;
        if (webm.kind === 'ok') return commit(e, webm.buffer, 'webm');
        recordFail('webm', webm.kind);
        const m4a = await fetchUrl(pair.m4a);
        if (disposed) return null;
        if (m4a.kind === 'ok') return commit(e, m4a.buffer, 'm4a');
        recordFail('m4a', m4a.kind);
        failed++;
        return null;
      } finally {
        settled.add(e.id);
        inFlightEntry.delete(e.id);
        if (!disposed) pending = Math.max(0, pending - 1);
      }
    })();
    inFlightEntry.set(e.id, promise);
    return promise;
  }

  function startPhase(phase: AudioPhase): Promise<void> {
    if (disposed) return Promise.resolve();
    const existing = phasePromises.get(phase);
    if (existing) return existing;
    const p = Promise.all(byPhase[phase].map(loadEntry)).then(() => undefined);
    phasePromises.set(phase, p);
    return p;
  }

  function loadPhase(phase: AudioPhase): Promise<void> {
    if (disposed || (phase !== 0 && phase !== 1 && phase !== 2)) return Promise.resolve();
    if (phase === 0) {
      p0Started = true;
      p0Promise ??= startPhase(0).finally(() => (p0Settled = true));
      return p0Promise;
    }
    if (phase === 1) {
      if (p0Settled) return startPhase(1);
      if (!p0Started || !p0Promise) return Promise.resolve();
      p1Chain ??= p0Promise.then(() => (disposed ? undefined : startPhase(1)));
      return p1Chain;
    }
    return startPhase(2);
  }

  return {
    loadPhase,
    get: (id) => (disposed ? null : (loaded.get(id) ?? null)),
    hasEntry: (id) => !disposed && validIds.has(id),
    hasMusicEntries: () => hasMusic,
    demand: (key) => {
      const hit = (e: AudioManifestEntry) =>
        key.endsWith('/') ? e.id.startsWith(key) : e.id === key;
      if (!disposed && !phasePromises.has(2) && byPhase[2].some(hit)) void startPhase(2);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pending = 0;
      hasMusic = false;
      loaded.clear();
      decodedByUrl.clear();
      failedUrls.clear();
      inFlightUrl.clear();
      for (const ac of [...controllers]) ac.abort();
      controllers.clear();
    },
    snapshot: () => ({
      pending,
      loaded: loaded.size,
      failed,
      webmFailed,
      m4aFailed,
      decodeFailed,
      sliceFailed,
      m4aFallbacks,
      selectedFormats: Object.fromEntries(selected.entries()),
      disposed,
    }),
  };
}
