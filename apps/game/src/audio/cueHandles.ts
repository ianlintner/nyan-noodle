import type { CueHandle, SfxName } from './synth';
import { createVoiceController, cuePolicy, type Category } from './voices';

/** Own each cue once. Classic remains unlimited; live uses the same handle for synth or sample. */
export function createCueHandles(nowMs: () => number, audioSeconds: () => number) {
  const classic = new Set<CueHandle>();
  let live: ReturnType<typeof createVoiceController> | null = null;

  function stopAll(): void {
    live?.stopAll();
    for (const handle of classic) handle.stop();
    classic.clear();
  }

  function setLive(enabled: boolean): void {
    if (enabled === !!live) return;
    stopAll();
    live = enabled ? createVoiceController(nowMs, () => 1000 * audioSeconds()) : null;
  }

  function play(cue: SfxName, build: (category: Category) => CueHandle): boolean {
    try {
      const owner = live;
      if (owner) {
        const policy = cuePolicy(cue);
        const admitted = owner.admit({
          ...policy,
          start(token) {
            const handle = build(policy.category);
            // Capture the owner: a late end after a switch cannot release a newer cue.
            void handle.ended.then(() => owner.ended(token));
            return { endMs: 1000 * handle.endTime, stop: () => handle.stop() };
          },
        });
        return admitted !== null;
      }

      // Older sources can omit ended. Keep the original play-time sweep for classic.
      const now = audioSeconds();
      for (const old of classic) {
        if (old.endTime <= now) {
          old.stop();
          classic.delete(old);
        }
      }
      const handle = build('sfx');
      classic.add(handle);
      void handle.ended.then(() => classic.delete(handle));
      return true;
    } catch {
      // playSfx rolls back partial construction. No successful start means no admission.
      return false;
    }
  }

  function snapshot() {
    const counts = live?.snapshot() ?? { activeVoices: 0, voiceCounts: { voice: 0, sfx: 0 } };
    return { activeCues: classic.size + counts.activeVoices, ...counts };
  }

  return { play, setLive, stopAll, snapshot };
}
