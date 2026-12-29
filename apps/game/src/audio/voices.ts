import type { SfxName } from './synth';

export type Priority = 0 | 1 | 2 | 3;
export type Category = 'sfx' | 'voice';
export type VoiceToken = symbol;

interface Policy {
  cue: SfxName;
  priority: Priority;
  category: Category;
}

export interface VoiceRequest extends Policy {
  durationMs: number;
  stop(): void;
}

interface Playback {
  endMs: number;
  stop(): void;
}

/** Prepare a silent source first. Activation may only follow retirement of a victim. */
interface ScheduledRequest extends Policy {
  start(token: VoiceToken, atMs: number): (Playback & { activate(): void }) | null;
}

const priorities: Record<SfxName, Priority> = {
  click: 0,
  boil: 0,
  sizzle: 0,
  topping: 0,
  servePerfect: 0,
  serveOk: 0,
  serveFail: 0,
  ticket: 1,
  coins: 1,
  meow: 2,
};

export function cuePolicy(cue: SfxName): Policy {
  return { cue, priority: priorities[cue], category: cue === 'meow' ? 'voice' : 'sfx' };
}

function cooldown(cue: SfxName, fastForward: boolean): number {
  // Stylebook 04-audio speed guard: at speed >= 4 meow widens to 2000 ms.
  return cue === 'meow' ? (fastForward ? 2000 : 1200) : cue === 'coins' ? 120 : 35;
}

interface Active extends Policy, Playback {
  token: VoiceToken;
}

function stop(source: Playback): void {
  try {
    source.stop();
  } catch {
    // A source that has already ended must not prevent the remaining stops.
  }
}

/**
 * Cooldowns run in monotonic milliseconds. Deadlines use the same clock for plain
 * requests, or a separate playback clock so suspension cannot expire queued notes.
 * No device access, timers or global clock. Map insertion order breaks ties.
 */
export function createVoiceController(
  nowMs: () => number,
  playbackMs?: () => number,
  fastForward?: () => boolean,
  stalled?: () => boolean,
) {
  const active = new Map<VoiceToken, Active>();
  const lastStart = new Map<SfxName, { wall: number; audio: number }>();
  let lastMs = 0;
  let lastPlayback = 0;
  let busy = false;
  let generation = 0;

  let pending: VoiceToken | null = null;

  function ended(token: VoiceToken, failed = false): void {
    if (token === pending) pending = null;
    const entry = active.get(token);
    if (failed && entry) retire(entry);
    else active.delete(token);
  }

  function retire(entry: Active): void {
    if (active.delete(entry.token)) stop(entry);
  }

  // Never move the clock back, or turn a bad sample into a burst of expirations.
  function update(plain?: VoiceRequest): boolean {
    const ms = nowMs();
    const playback = playbackMs ? playbackMs() : ms;
    if (
      !Number.isFinite(ms) ||
      ms < lastMs ||
      !Number.isFinite(playback) ||
      playback < lastPlayback
    ) {
      return false;
    }
    if (plain) {
      // Validate the entire interval before expiry can remove a healthy voice.
      if (typeof plain.stop !== 'function' || !Number.isFinite(plain.durationMs)) return false;
      const end = playback + plain.durationMs;
      if (!Number.isFinite(end) || end <= playback) return false;
    }
    lastMs = ms;
    lastPlayback = playback;
    for (const entry of active.values()) if (entry.endMs <= playback) retire(entry);
    return true;
  }

  function admit(request: VoiceRequest | ScheduledRequest): VoiceToken | null {
    const { cue, priority, category } = request;
    if (
      busy ||
      ('start' in request && typeof request.start !== 'function') ||
      typeof cue !== 'string' ||
      !Object.hasOwn(priorities, cue) ||
      cuePolicy(cue).category !== category ||
      !Number.isInteger(priority) ||
      priority < 0 ||
      priority > 3
    )
      return null;
    const session = generation;
    busy = true;
    try {
      if (!update('start' in request ? undefined : request) || session !== generation) return null;
      // While playback is stalled, wall time keeps advancing but every note
      // would start at one frozen timestamp. Reject instead of stacking cues.
      if (stalled?.()) return null;
      const previous = lastStart.get(cue);
      const gap = cooldown(cue, fastForward?.() ?? false);
      if (previous && lastMs - previous.wall < gap) return null;
      // Cooldowns govern admission. Also space scheduled starts on the audio timeline:
      // accepting two coins during a suspension must not stack them on the same sample.
      const atMs =
        previous && 'start' in request
          ? Math.max(lastPlayback, previous.audio + gap)
          : lastPlayback;
      if (!Number.isFinite(atMs)) return null;

      const entries = [...active.values()];
      const voiceFull =
        category === 'voice' && entries.filter((v) => v.category === 'voice').length >= 2;
      const cueFull =
        (cue === 'coins' || cue === 'topping') && entries.filter((v) => v.cue === cue).length >= 3;
      let victim: Active | undefined;
      if (active.size >= 12 || voiceFull || cueFull) {
        if (priority > 1) return null;
        victim = entries.find(
          (v) =>
            v.priority > priority &&
            (!voiceFull || v.category === category) &&
            (!cueFull || v.cue === cue),
        );
        if (!victim) return null;
      }

      // Build only after preflight, before charging a cooldown or evicting the victim.
      const token = Symbol(cue);
      pending = token;
      const source =
        'start' in request
          ? request.start(token, atMs)
          : { endMs: lastPlayback + request.durationMs, stop: () => request.stop(), activate() {} };
      if (!source || typeof source.stop !== 'function') return null;
      if (
        typeof source.activate !== 'function' ||
        !Number.isFinite(source.endMs) ||
        source.endMs <= atMs ||
        session !== generation ||
        pending !== token
      ) {
        stop(source);
        return null;
      }
      if (victim) retire(victim);
      try {
        if (session === generation && pending === token) source.activate();
      } catch {
        stop(source);
        return null;
      }
      // Teardown or completion can also happen inside stop() or activate().
      if (session !== generation || pending !== token) {
        stop(source);
        return null;
      }
      active.set(token, {
        token,
        cue,
        priority,
        category,
        endMs: source.endMs,
        stop: () => source.stop(),
      });
      lastStart.set(cue, { wall: lastMs, audio: atMs });
      return token;
    } catch {
      // A failed preparation never commits a victim, cooldown or place.
      return null;
    } finally {
      pending = null;
      busy = false;
    }
  }

  function stopAll(): void {
    generation++;
    const wasBusy = busy;
    busy = true;
    for (const entry of active.values()) retire(entry);
    lastStart.clear();
    busy = wasBusy;
  }

  function snapshot() {
    // Expiry stops run callbacks; hold busy so a nested admit cannot race the sweep.
    if (!busy) {
      busy = true;
      try {
        update();
      } finally {
        busy = false;
      }
    }
    const voiceCounts = { voice: 0, sfx: 0 };
    for (const entry of active.values()) voiceCounts[entry.category]++;
    return { activeVoices: active.size, voiceCounts };
  }

  return { admit, ended, stopAll, snapshot };
}
