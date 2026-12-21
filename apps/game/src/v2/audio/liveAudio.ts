/**
 * G3.4 direct audio adapter. Owns the shared AudioManager, persists player
 * preferences through AudioSettingsStore and maps sim events to verified SFX.
 * No Phaser/UI dependency: unit tests run with injected backends and audio.
 */
import { audio, type AudioManager } from '../../audio/manager';
import {
  AudioSettingsStore,
  DEFAULT_AUDIO_SETTINGS,
  type AudioSettings,
} from '../../audio/settings';
import type { SfxName } from '../../audio/synth';
import type { live } from '@nyan-noodle/sim';
type LiveEvent = ReturnType<typeof live.step>['events'][number];
type LiveEventType = LiveEvent['type'];
import { indexedDbBackend, localStorageBackend, type KeyValueBackend } from '../../meta/storage';

export type LiveAudioBackends = readonly KeyValueBackend[];

export function defaultAudioBackends(): LiveAudioBackends {
  return [indexedDbBackend(), localStorageBackend()];
}

/** Deterministic cue table. `null` means the event is intentionally silent. */
export const LIVE_SFX: Readonly<Record<LiveEventType, (event: LiveEvent) => SfxName | null>> = {
  arrive: () => null,
  seat: () => null,
  order: () => 'ticket',
  step: (e) => (e.value === 'ladle' ? 'boil' : e.value === 'noodles' ? 'sizzle' : 'topping'),
  served: (e) => ((e.quality ?? 0) >= 90 ? 'servePerfect' : 'serveOk'),
  tip: () => 'coins',
  heart: () => 'meow',
  yawn: () => 'serveFail',
  leave: () => null,
  flow: () => null,
  fever: () => 'servePerfect',
  event: () => 'click',
  phase: (e) => (e.value === 'lastCall' ? 'ticket' : null),
};

/** Total cue lookup: every event type returns a valid SfxName or null. */
export function sfxForEvent(event: LiveEvent): SfxName | null {
  return LIVE_SFX[event.type]?.(event) ?? null;
}

export type LiveAudioHandle = {
  readonly settings: AudioSettings;
  init(): Promise<void>;
  /** Call from the first real pointer/key gesture. */
  unlock(): Promise<void>;
  setMusicMode(mode: 'prep' | 'service'): void;
  play(event: LiveEvent): void;
  changeSettings(patch: Partial<AudioSettings>): Promise<AudioSettings>;
  saveSettings(): Promise<void>;
};

/** Wrap an AudioManager without touching its global default in tests. */
export function createLiveAudio(
  manager: AudioManager = audio,
  backends: LiveAudioBackends = defaultAudioBackends(),
): LiveAudioHandle {
  const list = backends.length > 0 ? backends : [];
  const store = new AudioSettingsStore(
    async (key) => {
      for (const backend of list) {
        try {
          const value = await backend.get(key);
          if (value !== null) return value;
        } catch {
          // Try the next backend; settings survive in memory either way.
        }
      }
      return null;
    },
    async (key, value) => {
      let wrote = false;
      for (const backend of list) {
        try {
          await backend.set(key, value);
          wrote = true;
        } catch {
          // IndexedDB can be blocked; localStorage still persists the setting.
        }
      }
      if (!wrote) throw new Error('no audio settings backend');
    },
  );
  let settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  return {
    get settings() {
      return settings;
    },
    async init() {
      settings = await store.read();
      manager.configure(settings);
    },
    async unlock() {
      await manager.unlock();
      manager.startMusic();
    },
    setMusicMode(mode) {
      manager.setMusicMode(mode);
    },
    play(event) {
      const sfx = sfxForEvent(event);
      if (sfx) manager.play(sfx);
    },
    async changeSettings(patch) {
      settings = { ...settings, ...patch };
      manager.configure(settings);
      return settings;
    },
    async saveSettings() {
      manager.configure(settings);
      try {
        await store.write(settings);
      } catch {
        // Optional preferences: keep working in memory if storage is denied.
      }
    },
  };
}

/** On a phase notice, select the prep or service loop. */
export function musicModeForPhase(phase: string): 'prep' | 'service' {
  return phase === 'service' ? 'service' : 'prep';
}
