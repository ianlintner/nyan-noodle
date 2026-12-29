import type { PreparedCue, SfxName } from './synth';
import { createVoiceController, cuePolicy, type Category } from './voices';

function stop(handle: PreparedCue): void {
  try {
    handle.stop();
  } catch {
    // One broken source must never strand the rest of a graph.
  }
}

/** Own each cue once. Classic remains unlimited; live uses the same handle for synth or sample. */
export function createCueHandles(
  nowMs: () => number,
  audioSeconds: () => number,
  fastForward?: () => boolean,
  stalled?: () => boolean,
) {
  const classic = new Set<PreparedCue>();
  let live: ReturnType<typeof createVoiceController> | null = null;
  let generation = 0;
  let busy = false;

  function retire(handle: PreparedCue): void {
    if (classic.delete(handle)) stop(handle);
  }

  function stopAll(): void {
    generation++;
    const wasBusy = busy;
    busy = true;
    live?.stopAll();
    for (const handle of classic) retire(handle);
    busy = wasBusy;
  }

  function setLive(enabled: boolean): void {
    if (enabled === !!live) return;
    stopAll();
    live = enabled
      ? createVoiceController(nowMs, () => 1000 * audioSeconds(), fastForward, stalled)
      : null;
  }

  function play(
    cue: SfxName,
    build: (category: Category, atSeconds: number) => PreparedCue,
  ): boolean {
    if (busy) return false;
    const session = generation;
    busy = true;
    try {
      const owner = live;
      if (owner) {
        const policy = cuePolicy(cue);
        const admitted = owner.admit({
          ...policy,
          start(token, atMs) {
            const handle = build(policy.category, atMs / 1000);
            // Capture the owner: a late end after a switch cannot release a newer cue.
            if (!handle.ended || typeof handle.ended.then !== 'function') {
              stop(handle);
              return null;
            }
            void handle.ended.then(
              () => owner.ended(token),
              () => owner.ended(token, true),
            );
            if (typeof handle.stop !== 'function' || typeof handle.activate !== 'function') {
              stop(handle);
              return null;
            }
            return {
              endMs: 1000 * handle.endTime,
              stop: () => handle.stop(),
              activate: () => handle.activate(),
            };
          },
        });
        return admitted !== null;
      }

      // Older sources can omit ended. Keep the original play-time sweep for classic.
      const now = audioSeconds();
      for (const old of classic) if (old.endTime <= now) retire(old);
      if (generation !== session) return false;
      const handle = build('sfx', now);
      try {
        void handle.ended.then(
          () => classic.delete(handle),
          () => retire(handle),
        );
        if (session === generation) handle.activate();
        if (session !== generation) return false;
        classic.add(handle);
        return true;
      } finally {
        if (!classic.has(handle)) stop(handle);
      }
    } catch {
      // The factory rolls back partial construction; no start means no admission.
      return false;
    } finally {
      busy = false;
    }
  }

  function snapshot() {
    const counts = live?.snapshot() ?? { activeVoices: 0, voiceCounts: { voice: 0, sfx: 0 } };
    return { activeCues: classic.size + counts.activeVoices, ...counts };
  }

  return { play, setLive, stopAll, snapshot };
}
