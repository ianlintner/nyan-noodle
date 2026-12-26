/**
 * The two needles of the cooking minigames: broth heat and the noodle sweep. Phaser-free,
 * so the timing rules a player feels are unit-testable. The scene owns stages and drawing.
 */

/** One heat sample per 60 Hz step, so the hold lasts as long on every screen. */
export const BROTH_STEP_MS = 1000 / 60;
/** Longest frame the hold will catch up on; a stall must not burn through the bowl. */
const BROTH_MAX_FRAME_MS = 100;
/** Seconds for one pass of the noodle bar. */
const NOODLE_SWEEP_SECONDS = 2.4;
/**
 * Sweep position before which a STOP is ignored on the first pass. HOLD and STOP are the
 * same key and the same button, so a player pulsing the heat would otherwise stop the
 * noodles raw the instant the broth finishes. Every requested doneness scores zero here.
 */
export const NOODLE_ARM_SWEEP = 0.25;

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/**
 * Elapsed frame time as seen at the Phaser-to-scene boundary. `Scene.update` receives
 * Phaser's delta-smoothed average, which stretches a 2.5 s reading pause over later
 * frames (a 30 Hz screen then cooks for nearly two seconds instead of one). The
 * TimeStep's raw elapsed time is the wall clock the player actually waited.
 */
export function frameElapsedMs(rawDelta: number, smoothedDelta: number): number {
  return Number.isFinite(rawDelta) && rawDelta >= 0 ? rawDelta : smoothedDelta;
}

export class CookGauges {
  /** Broth needle, 0..1. */
  heat = 0.5;
  /** Noodle bar, 0..1, wrapping. */
  sweep = 0;
  stopped = false;
  /** Time carried between frames; null until the player first turns the heat on. */
  private carryMs: number | null = null;
  private armed = false;

  /** A fresh ticket. */
  reset(): void {
    this.heat = 0.5;
    this.carryMs = null;
    this.startNoodles();
  }

  startNoodles(): void {
    this.sweep = 0;
    this.stopped = false;
    this.armed = false;
  }

  /**
   * Run the broth hold for one frame, calling `sample` once per 60 Hz step until it returns
   * false. Nothing runs before the first press, so reading the instructions cannot spoil the
   * broth.
   */
  heatFor(deltaMs: number, heating: boolean, beats: number, sample: () => boolean): void {
    if (this.carryMs === null && !heating) return;
    let left = (this.carryMs ?? 0) + Math.min(deltaMs, BROTH_MAX_FRAME_MS);
    while (left >= BROTH_STEP_MS - 1e-6) {
      left -= BROTH_STEP_MS;
      const drift = (Math.sin(beats * 0.6) * 0.3 + 0.5 - this.heat) * 0.02;
      this.heat = clamp01(this.heat + (heating ? 0.02 : -0.012) + drift);
      if (!sample()) break;
    }
    this.carryMs = Math.max(0, left);
  }

  sweepFor(deltaMs: number): void {
    if (!this.stopped) this.sweep = (this.sweep + deltaMs / 1000 / NOODLE_SWEEP_SECONDS) % 1;
    this.armed ||= this.sweep >= NOODLE_ARM_SWEEP;
  }

  /** Whether a press may stop the noodles yet. */
  get canStop(): boolean {
    return this.armed || this.sweep >= NOODLE_ARM_SWEEP;
  }
}
