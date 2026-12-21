import { describe, expect, it } from 'vitest';
import type { AudioManager } from '../../audio/manager';
import { DEFAULT_AUDIO_SETTINGS } from '../../audio/settings';
import type { SfxName } from '../../audio/synth';
import {
  LIVE_SFX,
  createLiveAudio,
  musicModeForPhase,
  sfxForEvent,
  type LiveAudioBackends,
} from './liveAudio';

type LiveEvent = Parameters<ReturnType<typeof createLiveAudio>['play']>[0];
type EventType = LiveEvent['type'];

const ALL_TYPES: readonly EventType[] = [
  'arrive',
  'seat',
  'order',
  'step',
  'served',
  'tip',
  'heart',
  'yawn',
  'leave',
  'flow',
  'fever',
  'event',
  'phase',
];
const SFX_NAMES: readonly SfxName[] = [
  'ticket',
  'sizzle',
  'boil',
  'topping',
  'servePerfect',
  'serveOk',
  'serveFail',
  'coins',
  'meow',
  'click',
];

const memory = (): LiveAudioBackends => [
  {
    name: 'memory',
    async get() {
      return null;
    },
    async set() {},
    async remove() {},
  },
];

const fakeManager = () => {
  const played: SfxName[] = [];
  const calls: string[] = [];
  const manager = {
    configure: (s: unknown) => calls.push(`configure:${JSON.stringify(s)}`),
    unlock: async () => {
      calls.push('unlock');
    },
    startMusic: () => calls.push('startMusic'),
    setMusicMode: (m: string) => calls.push(`mode:${m}`),
    setVolume: (c: string, v: number) => calls.push(`volume:${c}:${v}`),
    setMuted: (m: boolean) => calls.push(`muted:${m}`),
    play: (name: SfxName) => played.push(name),
  };
  return { manager: manager as unknown as AudioManager, played, calls };
};

describe('live audio event map', () => {
  it('covers all 13 LiveEventTypes with valid SfxName or null', () => {
    expect(Object.keys(LIVE_SFX).sort()).toEqual([...ALL_TYPES].sort());
    for (const type of ALL_TYPES) {
      const event = { type, tick: 0 } as LiveEvent;
      const name = sfxForEvent(event);
      expect(name === null || SFX_NAMES.includes(name)).toBe(true);
    }
  });

  it('maps step sub-values, quality and lastCall precisely', () => {
    expect(sfxForEvent({ type: 'step', tick: 0, value: 'ladle' } as LiveEvent)).toBe('boil');
    expect(sfxForEvent({ type: 'step', tick: 0, value: 'noodles' } as LiveEvent)).toBe('sizzle');
    expect(sfxForEvent({ type: 'step', tick: 0, value: 'topping' } as LiveEvent)).toBe('topping');
    expect(sfxForEvent({ type: 'served', tick: 0, quality: 95 } as LiveEvent)).toBe('servePerfect');
    expect(sfxForEvent({ type: 'served', tick: 0, quality: 40 } as LiveEvent)).toBe('serveOk');
    expect(sfxForEvent({ type: 'phase', tick: 0, value: 'lastCall' } as LiveEvent)).toBe('ticket');
    expect(sfxForEvent({ type: 'phase', tick: 0, value: 'closed' } as LiveEvent)).toBeNull();
  });

  it('selects prep/service mode from the phase notice', () => {
    expect(musicModeForPhase('service')).toBe('service');
    for (const phase of ['title', 'morning', 'closing']) {
      expect(musicModeForPhase(phase)).toBe('prep');
    }
  });
});

describe('createLiveAudio', () => {
  it('configures stored settings, unlocks and starts music on first gesture', async () => {
    const { manager, calls } = fakeManager();
    const audio = createLiveAudio(manager, memory());
    await audio.init();
    expect(calls[0]).toBe(`configure:${JSON.stringify(DEFAULT_AUDIO_SETTINGS)}`);
    await audio.unlock();
    expect(calls).toContain('unlock');
    expect(calls).toContain('startMusic');
  });

  it('sets music mode and plays a mapped SFX through the manager', async () => {
    const { manager, played, calls } = fakeManager();
    const audio = createLiveAudio(manager, memory());
    await audio.init();
    audio.setMusicMode('service');
    audio.play({ type: 'order', tick: 0 });
    expect(calls).toContain('mode:service');
    expect(played).toEqual(['ticket']);
  });

  it('persists changed volume/mute settings', async () => {
    const saved: string[] = [];
    const backends: LiveAudioBackends = [
      {
        name: 'localstorage',
        async get() {
          return null;
        },
        async set(_key, value) {
          saved.push(value);
        },
        async remove() {},
      },
    ];
    const { manager } = fakeManager();
    const audio = createLiveAudio(manager, backends);
    await audio.init();
    const settings = await audio.changeSettings({ music: 0.25, muted: true });
    expect(settings).toMatchObject({ music: 0.25, muted: true });
    await audio.saveSettings();
    expect(saved).toHaveLength(1);
    expect(JSON.parse(saved[0]!)).toMatchObject({ music: 0.25, muted: true });
  });
});
