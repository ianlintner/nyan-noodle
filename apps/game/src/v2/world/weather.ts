import type Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';

// Numeric constants verified against phaserjs/phaser@v4.2.1; this module and
// its jsdom tests never need a runtime `phaser` import.
const BLEND_ADD = 1;
const ATLAS = 'world-0';
const MAX_PARTICLES = 60;
const MAX_PARTICLES_REDUCED = 12;
const REDUCED_INTERVAL_FACTOR = 4; // 0.25x spawn rate under reducedMotion

/**
 * NN-A2.5 card contract pins precipitation at 8700 (above the 8600 glow band).
 * The stylebook's older 7.1 table says 8200; the card is the complete spec for
 * this ticket, so 8700 wins here. Documented delta, not an accidental drift.
 */
export const DEPTH_WEATHER = 8700;
export const RAIN_NIGHT_TINT = 0x5b6fa6;

/** Single source of truth for the mode union and both setter whitelists. */
export const WEATHER_MODES = ['clear', 'rain', 'petals', 'leaves', 'snow', 'fireflies'] as const;
export type WeatherMode = (typeof WEATHER_MODES)[number];
export function isWeatherMode(value: unknown): value is WeatherMode {
  return typeof value === 'string' && (WEATHER_MODES as readonly string[]).includes(value);
}

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
type Opts = {
  readonly quality: 'high' | 'low';
  readonly reducedMotion: boolean;
  readonly roomBudget: () => number;
};
type Config = {
  readonly frames: readonly string[];
  readonly cap: number;
  readonly lowCap: number;
  readonly depth: number;
  readonly interval: number;
  readonly extra?: Readonly<Record<string, unknown>>;
  readonly reducedExtra?: Readonly<Record<string, unknown>>;
};

/** 50% channel-wise blend toward the cool rain-night tint, +0.06 alpha to 0.54. */
export function blendRainNight(
  baseColor: number,
  baseAlpha: number,
): { color: number; alpha: number } {
  const rr = (RAIN_NIGHT_TINT >> 16) & 255;
  const gg = (RAIN_NIGHT_TINT >> 8) & 255;
  const bb = RAIN_NIGHT_TINT & 255;
  const ch = (shift: number, target: number) =>
    Math.round((((baseColor >> shift) & 255) + target) / 2) << shift;
  return {
    color: ch(16, rr) | ch(8, gg) | ch(0, bb),
    alpha: Math.min(0.54, baseAlpha + 0.06),
  };
}

// prettier-ignore
const CONFIGS: Record<Exclude<WeatherMode, 'clear'>, Config> = {
  rain: { frames: ['fx/rain_drop'], cap: 45, lowCap: 22, depth: DEPTH_WEATHER, interval: 48,
    extra: { lifespan: 1100, speedY: { min: 240, max: 300 }, speedX: { min: -70, max: -50 } },
    // Reduced motion: gentle vertical drizzle, never fast diagonal streaks.
    reducedExtra: { lifespan: 1600, speedY: { min: 80, max: 110 }, speedX: { min: 0, max: 0 } } },
  petals: { frames: ['fx/petal_0', 'fx/petal_1'], cap: 20, lowCap: 10, depth: DEPTH_WEATHER, interval: 180,
    extra: { lifespan: 2400, speedY: { min: 24, max: 38 }, speedX: { min: -18, max: 18 } } },
  leaves: { frames: ['fx/leaf_0', 'fx/leaf_1'], cap: 20, lowCap: 10, depth: DEPTH_WEATHER, interval: 190,
    extra: { lifespan: 2600, speedY: { min: 20, max: 34 }, speedX: { min: -22, max: 12 } } },
  snow: { frames: ['fx/snow_0', 'fx/snow_1'], cap: 24, lowCap: 12, depth: DEPTH_WEATHER, interval: 140,
    extra: { lifespan: 3200, speedY: { min: 12, max: 22 }, speedX: { min: -6, max: 6 } } },
  // DEPTH_GLOW: additive motes mingle with the lantern halos.
  fireflies: { frames: ['fx/firefly_0', 'fx/firefly_1'], cap: 12, lowCap: 6, depth: 8600, interval: 320,
    extra: { lifespan: 2200, speedY: { min: -10, max: -3 }, speedX: { min: -8, max: 8 }, blendMode: BLEND_ADD } },
};

const RIPPLE_FRAMES = ['fx/rain_ripple_0', 'fx/rain_ripple_1', 'fx/rain_ripple_2'];
const RIPPLE_CAP = 10;
const RIPPLE_INTERVAL = 260;

/**
 * Deterministic, lazily allocated weather emitters. The constructor creates
 * NO emitters: `clear` is free, and the three legacy lighting emitters keep
 * their stable indices until a weather mode is actually selected.
 */
export class WeatherFx {
  private mode: WeatherMode = 'clear';
  private lowQuality: boolean;
  private readonly reducedMotion: boolean;
  private readonly roomSize: { readonly w: number; readonly h: number };
  private readonly scene: Phaser.Scene;
  private readonly roomBudget: () => number;
  private main?: Emitter;
  private ripples?: Emitter;
  private accumulator = 0;
  private rippleAccumulator = 0;
  private tick = 0;
  private disposed = false;

  constructor(
    scene: Phaser.Scene,
    roomSize: { readonly w: number; readonly h: number },
    opts: Opts,
  ) {
    this.scene = scene;
    this.roomSize = roomSize;
    this.lowQuality = opts.quality === 'low';
    this.reducedMotion = opts.reducedMotion;
    this.roomBudget = opts.roomBudget;
  }

  getMode(): WeatherMode {
    return this.mode;
  }

  setMode(mode: WeatherMode): void {
    if (this.disposed || !isWeatherMode(mode) || mode === this.mode) return;
    this.teardown();
    this.mode = mode;
    this.accumulator = 0;
    this.rippleAccumulator = 0;
    if (mode === 'clear' || typeof this.scene.add.particles !== 'function') return;
    const config = CONFIGS[mode];
    const extra = this.reducedMotion ? (config.reducedExtra ?? config.extra) : config.extra;
    this.main = this.makeEmitter(config.frames, config.depth, extra);
    if (mode === 'rain' && !this.reducedMotion && !this.lowQuality)
      this.ripples = this.makeEmitter(RIPPLE_FRAMES, DEPTH_WEATHER, {
        lifespan: 620,
        speedX: { min: -3, max: 3 },
      });
  }

  update(_time: number, delta: number): void {
    if (this.mode === 'clear' || !this.main) return;
    const dt = Math.max(0, Number.isFinite(delta) ? delta : 0);
    const config = CONFIGS[this.mode as Exclude<WeatherMode, 'clear'>];
    const interval = config.interval * (this.reducedMotion ? REDUCED_INTERVAL_FACTOR : 1);
    this.accumulator += dt;
    while (this.accumulator >= interval) {
      this.accumulator -= interval;
      // Re-read headroom on EVERY spawn: roomBudget() includes weather itself,
      // so this charges each tick against the shared global cap.
      this.spawnWithin(this.main, this.modeCap(config), config.frames.length === 1, false);
    }
    if (!this.ripples) return;
    // Independent clock: ripples must not depend on a frame that spawned rain.
    this.rippleAccumulator += dt;
    while (this.rippleAccumulator >= RIPPLE_INTERVAL) {
      this.rippleAccumulator -= RIPPLE_INTERVAL;
      this.spawnWithin(this.ripples, RIPPLE_CAP, false, true);
    }
  }

  onViewportChange(vp: ViewportModel): void {
    const wasLow = this.lowQuality;
    this.lowQuality = vp.quality === 'low';
    if (wasLow === this.lowQuality) return;
    // Quality changes affect every mode's cap; rain also gains/loses its
    // high-quality-only ripple emitter, so rebuild the active mode wholesale.
    if (this.mode !== 'clear') {
      const mode = this.mode;
      this.mode = 'clear';
      this.setMode(mode);
    }
  }

  getMainParticleCount(): number {
    return this.aliveOf(this.main);
  }

  getRippleParticleCount(): number {
    return this.aliveOf(this.ripples);
  }

  getActiveParticleCount(): number {
    return this.getMainParticleCount() + this.getRippleParticleCount();
  }

  destroy(): void {
    this.disposed = true;
    this.teardown();
    this.mode = 'clear';
  }

  private modeCap(config: Config): number {
    if (this.reducedMotion) return Math.min(config.lowCap, MAX_PARTICLES_REDUCED);
    return Math.min(this.lowQuality ? config.lowCap : config.cap, MAX_PARTICLES);
  }

  private makeEmitter(
    frames: readonly string[],
    depth: number,
    extra: Readonly<Record<string, unknown>> | undefined,
  ): Emitter {
    return this.scene.add
      .particles(0, 0, ATLAS, {
        frame: [...frames],
        emitting: false,
        alpha: { start: 1, end: 0 },
        lifespan: 1400,
        ...extra,
      })
      .setDepth(depth);
  }

  /** Spawn at most one particle, re-reading the shared headroom right before. */
  private spawnWithin(e: Emitter, cap: number, falling: boolean, ground: boolean): void {
    const room = Math.min(cap - this.aliveOf(e), Math.max(0, this.roomBudget()));
    if (room <= 0) return;
    const { w, h } = this.roomSize;
    this.tick = (this.tick * 1664525 + 1013904223) >>> 0;
    const x = 8 + (this.tick % Math.max(1, w - 16));
    this.tick = (this.tick * 1664525 + 1013904223) >>> 0;
    const y = ground ? h - 12 : falling ? -8 : 16 + (this.tick % Math.max(1, h - 32));
    e.explode(1, x, y);
  }

  private aliveOf(e: Emitter | undefined): number {
    return e?.getAliveParticleCount() ?? 0;
  }

  private teardown(): void {
    this.main?.destroy();
    this.ripples?.destroy();
    this.main = undefined;
    this.ripples = undefined;
    this.accumulator = 0;
    this.rippleAccumulator = 0;
  }
}
