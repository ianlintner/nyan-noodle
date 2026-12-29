/**
 * Production audio manifest (section 4 of NN-S1).
 * Empty until NN-S2 supplies approved audio assets under its separate gates.
 */
import type { AudioManifestEntry } from './sprites';
import { resolveTestManifest } from './testManifest';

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
