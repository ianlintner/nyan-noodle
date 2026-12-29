/**
 * Production audio manifest and manifest/URL validation helpers (NN-S1 section 4).
 * Production manifest stays empty until NN-S2 supplies approved audio assets.
 */
import type { AudioBufferLike, SfxName } from './synth';
import { isMusicState, type StemId } from './scheduler';
import { resolveTestManifest } from './testManifest';

export type AudioPhase = 0 | 1 | 2;
export interface AudioManifestEntry {
  readonly id: string;
  readonly phase: AudioPhase;
  readonly webm: string;
  readonly m4a: string;
  readonly startSeconds: number;
  readonly durationSeconds: number;
}

export const SLICE_EPS = 1e-6;
export const ASSET_PREFIX = 'assets/audio/';
const ENTRY_KEYS: ReadonlySet<string> = new Set([
  'id',
  'phase',
  'webm',
  'm4a',
  'startSeconds',
  'durationSeconds',
]);
const SFX_MAP = {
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
} satisfies Record<SfxName, 1>;
const SFX_NAMES: ReadonlySet<string> = new Set(Object.keys(SFX_MAP));
const STEM_MAP = { base: 1, percussion: 1, arpeggio: 1, lead: 1 } satisfies Record<StemId, 1>;
const STEM_IDS: ReadonlySet<string> = new Set(Object.keys(STEM_MAP));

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

export function isValidEntry(raw: unknown): raw is AudioManifestEntry {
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

export function sliceFits(buf: AudioBufferLike | null | undefined, e: AudioManifestEntry): boolean {
  const dur = buf?.duration;
  return (
    typeof dur === 'number' &&
    Number.isFinite(dur) &&
    dur > 0 &&
    e.startSeconds < dur &&
    e.startSeconds + e.durationSeconds <= dur + SLICE_EPS &&
    Math.min(e.durationSeconds, dur - e.startSeconds) > 0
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
    if (!okProto || parsed.search || parsed.hash || parsed.username || parsed.password) return null;
    if (!abs && parsed.origin !== new URL(origin).origin) return null;
    if (!parsed.pathname.endsWith('/')) parsed.pathname += '/';
    if (parsed.pathname.startsWith('//')) return null;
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
    if (
      url.origin !== parsed.base.origin ||
      url.search ||
      url.hash ||
      url.username ||
      url.password ||
      url.pathname.startsWith('//') ||
      !url.pathname.startsWith(`${parsed.base.pathname}${ASSET_PREFIX}`)
    ) {
      return null;
    }
    const out = parsed.relative ? url.pathname : url.href;
    if (parsed.relative && (!out.startsWith('/') || out.startsWith('//'))) return null;
    return new URL(out, parsed.base.origin).origin === parsed.base.origin ? out : null;
  } catch {
    return null;
  }
}

export const PRODUCTION_AUDIO_MANIFEST: readonly AudioManifestEntry[] = Object.freeze([]);

/**
 * Resolve the active manifest once at boot.
 * Normal builds (`VITE_AUDIO_TEST !== '1'`) always return the empty production
 * manifest and ignore `?audioFixture=...`.
 */
export function resolveLiveManifest(): readonly AudioManifestEntry[] {
  if (import.meta.env.VITE_AUDIO_TEST === '1') {
    return resolveTestManifest();
  }
  return PRODUCTION_AUDIO_MANIFEST;
}
