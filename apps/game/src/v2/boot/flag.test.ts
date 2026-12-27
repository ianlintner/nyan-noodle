import { describe, expect, it, vi } from 'vitest';
import { hasExplicitRoomParam, isV2Enabled, readV2Flags } from './flag';

describe('isV2Enabled', () => {
  it('turns on for ?v2=1', () => {
    expect(isV2Enabled('?v2=1', { getItem: () => null })).toBe(true);
  });

  it('stays classic for no query and no stored flag', () => {
    expect(isV2Enabled('', { getItem: () => null })).toBe(false);
    expect(isV2Enabled('?v2=0', { getItem: () => null })).toBe(false);
  });

  it('turns on for the persisted nyan-noodle/v2 key', () => {
    expect(
      isV2Enabled('', { getItem: (key: string) => (key === 'nyan-noodle/v2' ? '1' : null) }),
    ).toBe(true);
  });

  it('falls back to the query param when storage throws', () => {
    const denied: Pick<Storage, 'getItem'> = {
      getItem: () => {
        throw new Error('storage denied');
      },
    };
    expect(isV2Enabled('', denied)).toBe(false);
    expect(isV2Enabled('?v2=1', denied)).toBe(true);
  });

  it('uses window.localStorage by default', () => {
    vi.stubGlobal('localStorage', { getItem: () => '1' });
    expect(isV2Enabled('')).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('readV2Flags', () => {
  it('pins every default', () => {
    expect(readV2Flags('')).toEqual({
      v2: false,
      quality: 'high',
      largeUi: false,
      leftHanded: false,
      reducedMotion: false,
      room: 'cart',
      scene: 'world',
    });
  });

  it('reads all six non-v2 keys from exact query params', () => {
    expect(
      readV2Flags(
        '?v2=1&quality=low&largeUi=1&leftHanded=1&reducedMotion=1&room=grand-hall&scene=kit',
      ),
    ).toEqual({
      v2: true,
      quality: 'low',
      largeUi: true,
      leftHanded: true,
      reducedMotion: true,
      room: 'grand-hall',
      scene: 'kit',
    });
  });

  it('rejects inexact values', () => {
    expect(readV2Flags('?quality=LOW&largeUi=true&room=hall&scene=other')).toEqual({
      v2: false,
      quality: 'high',
      largeUi: false,
      leftHanded: false,
      reducedMotion: false,
      room: 'cart',
      scene: 'world',
    });
  });

  it('reads a nonnegative integer seed', () => {
    expect(readV2Flags('?seed=42')).toEqual({
      v2: false,
      quality: 'high',
      largeUi: false,
      leftHanded: false,
      reducedMotion: false,
      room: 'cart',
      scene: 'world',
      seed: 42,
    });
  });

  it('ignores invalid seeds', () => {
    for (const bad of ['-1', 'abc', '1.5', '']) {
      expect(readV2Flags(`?seed=${bad}`)).not.toHaveProperty('seed');
    }
  });

  it('reads a valid pace and can combine it with a seed', () => {
    expect(readV2Flags('?pace=1.5x')).toMatchObject({ pace: '1.5x' });
    expect(readV2Flags('?seed=7&pace=1x')).toMatchObject({ seed: 7, pace: '1x' });
    expect(readV2Flags('?pace=2x')).not.toHaveProperty('pace');
  });

  it('accepts all five tier ids and detects an explicit room param', () => {
    for (const room of ['cart', 'stall', 'small-shop', 'ramen-bar', 'grand-hall'] as const)
      expect(readV2Flags(`?room=${room}`).room).toBe(room);
    expect(hasExplicitRoomParam('?v2=1&room=stall')).toBe(true);
    expect(hasExplicitRoomParam('?v2=1')).toBe(false);
  });
});
