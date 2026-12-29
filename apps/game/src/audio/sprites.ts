/**
 * Staged dual-format audio loader (NN-S1 section 4).
 * Validates manifest entries before any fetch, deduplicates concurrent loads per
 * entry/format, enforces a 10 s AbortController timeout, probes WebM first with
 * one M4A fallback, and ignores late completions after dispose.
 */
import type { AudioBufferLike, SfxName } from './synth';
import { isMusicState, type StemId } from './scheduler';

export type AudioPhase = 0 | 1 | 2;
export type AudioFormat = 'webm' | 'm4a';
export interface AudioManifestEntry {
  readonly id: string;
  readonly phase: AudioPhase;
  readonly webm: string;
  readonly m4a: string;
  readonly startSeconds: number;
  readonly durationSeconds: number;
}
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
  dispose(): void;
  snapshot(): AudioLoaderSnapshot;
}

export const FETCH_TIMEOUT_MS = 10_000;
export const SLICE_EPS = 1e-6;
const ASSET_PREFIX = 'assets/audio/';
const KEYS = ['id', 'phase', 'webm', 'm4a', 'startSeconds', 'durationSeconds'] as const;
const ENTRY_KEYS: ReadonlySet<string> = new Set(KEYS);
const SFX_NAMES: ReadonlySet<string> = new Set(
  Object.keys({
    ticket: 1,
    sizzle: 1,
    boil: 1,
    topping: 1,
    servePerfect: 1,
    serveOk: 1,
    serveFail: 1,
    coins: 1,
    meow: 1,
    click: 1,
  } satisfies Record<SfxName, 1>),
);
const STEM_IDS: ReadonlySet<string> = new Set(
  Object.keys({ base: 1, percussion: 1, arpeggio: 1, lead: 1 } satisfies Record<StemId, 1>),
);

function hasBadChar(s: string, extra: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c <= 0x20 || c === 0x7f || extra.includes(s[i]!)) return true;
  }
  return false;
}

/** True only for an existing SfxName or `music/<state>/<stem>` from section 3. */
export function isValidAssetId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  if (SFX_NAMES.has(id)) return true;
  const parts = id.split('/');
  return (
    parts.length === 3 && parts[0] === 'music' && isMusicState(parts[1]) && STEM_IDS.has(parts[2]!)
  );
}

/** True for a safe relative path strictly under `assets/audio/`. */
export function isValidAssetPath(path: unknown): path is string {
  if (typeof path !== 'string' || !path.startsWith(ASSET_PREFIX)) return false;
  if (path.length <= ASSET_PREFIX.length || hasBadChar(path, '\\?#%:')) return false;
  return path.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

function isValidEntry(raw: unknown): raw is AudioManifestEntry {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const keys = Object.keys(raw);
  if (keys.length !== ENTRY_KEYS.size || !keys.every((k) => ENTRY_KEYS.has(k))) return false;
  const e = raw as AudioManifestEntry;
  return (
    isValidAssetId(e.id) &&
    (e.phase === 0 || e.phase === 1 || e.phase === 2) &&
    isValidAssetPath(e.webm) &&
    isValidAssetPath(e.m4a) &&
    Number.isFinite(e.startSeconds) &&
    e.startSeconds >= 0 &&
    Number.isFinite(e.durationSeconds) &&
    e.durationSeconds > 0
  );
}

function sliceFits(buf: AudioBufferLike | null | undefined, e: AudioManifestEntry): boolean {
  const dur = buf?.duration;
  return (
    typeof dur === 'number' &&
    Number.isFinite(dur) &&
    dur > 0 &&
    e.startSeconds + e.durationSeconds <= dur + SLICE_EPS
  );
}

function parseBase(raw: string): { base: URL; relative: boolean } | null {
  if (!raw || hasBadChar(raw, '\\?#') || raw.startsWith('//')) return null;
  const abs = /^https?:\/\//i.test(raw);
  if (!abs && !raw.startsWith('/')) return null;
  try {
    const loc = globalThis.location?.origin;
    const origin = typeof loc === 'string' && loc !== 'null' ? loc : 'http://127.0.0.1';
    const parsed = abs ? new URL(raw) : new URL(raw, origin);
    const okProto = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    if (!okProto || parsed.search || parsed.hash) return null;
    if (!parsed.pathname.endsWith('/')) parsed.pathname += '/';
    return { base: parsed, relative: !abs };
  } catch {
    return null;
  }
}

/** Resolve a validated relative path against Vite BASE_URL without changing authority. */
export function resolveAssetUrl(baseUrl: string, relativePath: string): string | null {
  if (!isValidAssetPath(relativePath)) return null;
  const parsed = parseBase(baseUrl);
  if (!parsed) return null;
  try {
    const url = new URL(relativePath, parsed.base);
    if (url.origin !== parsed.base.origin || url.search || url.hash) return null;
    if (!url.pathname.startsWith(`${parsed.base.pathname}${ASSET_PREFIX}`)) return null;
    return parsed.relative ? url.pathname : url.href;
  } catch {
    return null;
  }
}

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
    if (isValidEntry(raw)) counts.set(raw.id, (counts.get(raw.id) ?? 0) + 1);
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
  const inFlightEntry = new Map<string, Promise<LoadedAudioSlice | null>>();
  const inFlightFmt = new Map<string, Promise<Outcome>>();
  const settled = new Set<string>();
  const controllers = new Set<AbortController>();
  const phasePromises = new Map<AudioPhase, Promise<void>>();
  let p0Started = false;
  let p0Settled = byPhase[0].length === 0;
  let p0Promise: Promise<void> | null = null;
  let p1Chain: Promise<void> | null = null;
  let hasMusic = [...validIds].some((id) => id.startsWith('music/'));

  function fetchFmt(e: AudioManifestEntry, fmt: AudioFormat): Promise<Outcome> {
    const key = `${e.id}:${fmt}`;
    const existing = inFlightFmt.get(key);
    if (existing) return existing;
    const promise = (async (): Promise<Outcome> => {
      const url = urls.get(e.id)?.[fmt];
      if (disposed || !fetchFn || !decodeFn || !url) return { kind: 'fetch-error' };
      const ac = new AbortController();
      controllers.add(ac);
      const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
      const off = () => disposed || ac.signal.aborted;
      try {
        const res = await abortRace(
          Promise.resolve().then(() => fetchFn(url, { signal: ac.signal })),
          ac.signal,
        );
        if (off()) return { kind: 'aborted' };
        if (!res?.ok) return { kind: 'fetch-error' };
        const bytes = await abortRace(res.arrayBuffer(), ac.signal);
        if (off()) return { kind: 'aborted' };
        let buffer: AudioBufferLike;
        try {
          buffer = await abortRace(decodeFn(bytes), ac.signal);
        } catch {
          return { kind: off() ? 'aborted' : 'decode-error' };
        }
        if (off()) return { kind: 'aborted' };
        return buffer && typeof buffer.duration === 'number'
          ? { kind: 'ok', buffer }
          : { kind: 'decode-error' };
      } catch {
        return { kind: off() ? 'aborted' : 'fetch-error' };
      } finally {
        clearTimeout(timer);
        controllers.delete(ac);
        inFlightFmt.delete(key);
      }
    })();
    inFlightFmt.set(key, promise);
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
        if (!fetchFn || !decodeFn) return (failed++, null);
        const webm = await fetchFmt(e, 'webm');
        if (disposed) return null;
        if (webm.kind === 'ok') return commit(e, webm.buffer, 'webm');
        recordFail('webm', webm.kind);
        const m4a = await fetchFmt(e, 'm4a');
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
    dispose() {
      if (disposed) return;
      disposed = true;
      pending = 0;
      hasMusic = false;
      loaded.clear();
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
