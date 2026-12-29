import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRODUCTION_AUDIO_MANIFEST, resolveLiveManifest } from './assets';
import { isLoopbackHostname, parseAudioFixtureMode, resolveTestManifest } from './testManifest';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('manifest gating', () => {
  it('keeps the production manifest empty and ignores query parameters in normal builds', () => {
    expect(PRODUCTION_AUDIO_MANIFEST).toEqual([]);
    vi.stubEnv('VITE_AUDIO_TEST', '');
    expect(resolveLiveManifest()).toEqual([]);
    expect(
      resolveTestManifest({
        envFlag: '',
        hostname: '127.0.0.1',
        search: '?audioFixture=webm-ok',
      }),
    ).toEqual([]);
    expect(
      resolveTestManifest({
        envFlag: '0',
        hostname: 'localhost',
        search: '?audioFixture=m4a-fallback',
      }),
    ).toEqual([]);
  });

  it('enforces exact loopback hostnames', () => {
    expect(isLoopbackHostname('127.0.0.1')).toBe(true);
    expect(isLoopbackHostname('localhost')).toBe(true);
    expect(isLoopbackHostname('[::1]')).toBe(true);
    expect(isLoopbackHostname('LOCALHOST')).toBe(true);
    expect(isLoopbackHostname('localhost.evil.test')).toBe(false);
    expect(isLoopbackHostname('127.0.0.1.nip.io')).toBe(false);
    expect(isLoopbackHostname('example.com')).toBe(false);
    expect(isLoopbackHostname('0.0.0.0')).toBe(false);
  });

  it('accepts only the closed single audioFixture values', () => {
    for (const mode of ['webm-ok', 'm4a-fallback', 'both-404', 'bad-decode', 'bad-slice']) {
      expect(parseAudioFixtureMode(`?audioFixture=${mode}`)).toBe(mode);
    }
    expect(parseAudioFixtureMode('')).toBeNull();
    expect(parseAudioFixtureMode('?audioFixture=other')).toBeNull();
    expect(parseAudioFixtureMode('?audioFixture=webm-ok&audioFixture=bad-slice')).toBeNull();
  });

  it('returns the fixture entry only when env flag, loopback host, and valid query all match', () => {
    for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
      expect(
        resolveTestManifest({ envFlag: '1', hostname, search: '?audioFixture=webm-ok' }),
      ).toEqual([
        {
          id: 'coins',
          phase: 0,
          webm: 'assets/audio/__fixture__/probe.webm',
          m4a: 'assets/audio/__fixture__/probe.m4a',
          startSeconds: 0,
          durationSeconds: 0.05,
        },
      ]);
    }
    expect(
      resolveTestManifest({
        envFlag: '1',
        hostname: '127.0.0.1',
        search: '?audioFixture=bad-slice',
      })[0]?.durationSeconds,
    ).toBe(1000);
    expect(
      resolveTestManifest({
        envFlag: '1',
        hostname: 'example.com',
        search: '?audioFixture=webm-ok',
      }),
    ).toEqual([]);
    expect(
      resolveTestManifest({ envFlag: '1', hostname: '127.0.0.1', search: '?audioFixture=bogus' }),
    ).toEqual([]);
    expect(resolveTestManifest({ envFlag: '1', hostname: '127.0.0.1', search: '' })).toEqual([]);
  });

  it('activates resolveLiveManifest only when VITE_AUDIO_TEST === "1" and location matches', () => {
    const orig = window.location.href;
    window.history.replaceState({}, '', '/?audioFixture=webm-ok');
    try {
      vi.stubEnv('VITE_AUDIO_TEST', '');
      expect(resolveLiveManifest()).toEqual([]);
      vi.stubEnv('VITE_AUDIO_TEST', '1');
      expect(resolveLiveManifest()).toHaveLength(1);
    } finally {
      window.history.replaceState({}, '', orig);
    }
  });
});
