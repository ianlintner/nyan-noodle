/**
 * Boot-only test manifest seam (section 4 of NN-S1).
 * Activates ONLY when ALL THREE hold:
 *   1. VITE_AUDIO_TEST === '1'
 *   2. loopback hostname (127.0.0.1, localhost, [::1])
 *   3. closed `audioFixture` query value in webm-ok|m4a-fallback|both-404|bad-decode|bad-slice
 * Normal builds always return an empty manifest and bundle no raw fixture media.
 */
import type { AudioManifestEntry } from './sprites';

export type AudioFixtureMode = 'webm-ok' | 'm4a-fallback' | 'both-404' | 'bad-decode' | 'bad-slice';

const FIXTURE_MODES: ReadonlySet<string> = new Set<AudioFixtureMode>([
  'webm-ok',
  'm4a-fallback',
  'both-404',
  'bad-decode',
  'bad-slice',
]);

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

const EMPTY_MANIFEST: readonly AudioManifestEntry[] = Object.freeze([]);

export interface TestManifestInput {
  readonly envFlag?: string;
  readonly hostname?: string;
  readonly search?: string;
}

/** Parse and validate the closed `audioFixture` query value. */
export function parseAudioFixtureMode(search: string): AudioFixtureMode | null {
  if (typeof search !== 'string' || !search.length) return null;
  const params = new URLSearchParams(search);
  const values = params.getAll('audioFixture');
  if (values.length !== 1) return null;
  const value = values[0]!;
  return FIXTURE_MODES.has(value) ? (value as AudioFixtureMode) : null;
}

/** True only for the three permitted loopback hostnames. */
export function isLoopbackHostname(hostname: string): boolean {
  return typeof hostname === 'string' && LOOPBACK_HOSTNAMES.has(hostname.toLowerCase());
}

/** Resolve the test-only fixture manifest. Never mutates global state or fetches. */
export function resolveTestManifest(input: TestManifestInput = {}): readonly AudioManifestEntry[] {
  const envFlag = input.envFlag ?? import.meta.env.VITE_AUDIO_TEST;
  if (envFlag !== '1') return EMPTY_MANIFEST;

  const hostname =
    input.hostname ??
    (typeof globalThis.location?.hostname === 'string' ? globalThis.location.hostname : '');
  if (!isLoopbackHostname(hostname)) return EMPTY_MANIFEST;

  const search =
    input.search ??
    (typeof globalThis.location?.search === 'string' ? globalThis.location.search : '');
  const mode = parseAudioFixtureMode(search);
  if (!mode) return EMPTY_MANIFEST;

  return Object.freeze([
    Object.freeze({
      id: 'coins',
      phase: 0 as const,
      webm: 'assets/audio/__fixture__/probe.webm',
      m4a: 'assets/audio/__fixture__/probe.m4a',
      startSeconds: 0,
      durationSeconds: mode === 'bad-slice' ? 1000 : 0.05,
    }),
  ]);
}
