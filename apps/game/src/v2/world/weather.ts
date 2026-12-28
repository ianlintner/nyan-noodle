import type Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';

// Numeric constants verified against phaserjs/phaser@v4.2.1; this module and
// its jsdom tests never need a runtime `phaser` import.
const BLEND_ADD = 1;
const ATLAS = 'world-0';
const MAX_PARTICLES = 60;
const MAX_PARTICLES_REDUCED = 12;
const REDUCED_INTERVAL_FACTOR = 4; // 0.25x spawn rate under reducedMotion

/** Stylebook 7.1/7.2: weather sits at 8200, below the 8500 ambient multiply
 * pass and the 9000 in-world bubbles, so rain reads as part of the rainy night
 * instead of floating un-tinted above it. Fireflies keep the 8600 glow band. */
export const DEPTH_WEATHER = 8200;
export const RAIN_NIGHT_TINT = 0x5b6fa6;

export type WeatherMode = 'clear' | 'rain' | 'petals' | 'leaves' | 'snow' | 'fireflies';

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
    extra: { lifespan: 1100, speedY: { min: 240, max: 300 }, speedX: { min: -70, max: -50 } } },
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
    if (mode === this.mode) return;
    this.teardown();
    this.mode = mode;
    this.accumulator = 0;
    this.rippleAccumulator = 0;
    if (mode === 'clear' || typeof this.scene.add.particles !== 'function') return;
    const config = CONFIGS[mode];
    this.main = this.makeEmitter(config.frames, config.depth, config.extra);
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
    let spawned = 0;
    // The owner reports total headroom; re-read it on every spawn tick.
    const budget = Math.max(0, this.roomBudget());
    while (this.accumulator >= interval) {
      this.accumulator -= interval;
      const cap = this.modeCap(config);
      const room = Math.min(cap - this.aliveOf(this.main), budget - spawned);
      const n = Math.min(1, room);
      if (n > 0) {
        this.spawn(this.main, n, config.frames.length === 1);
        spawned += n;
      }
    }
    if (this.ripples && spawned > 0) {
      this.rippleAccumulator += dt;
      while (this.rippleAccumulator >= RIPPLE_INTERVAL) {
        this.rippleAccumulator -= RIPPLE_INTERVAL;
        const room = Math.min(RIPPLE_CAP - this.aliveOf(this.ripples), budget - spawned);
        if (room > 0) this.spawn(this.ripples, 1, false, true);
      }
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

  /** Deterministic positions: a fixed LCG keeps rain streaks reproducible. */
  private spawn(emitter: Emitter, count: number, falling: boolean, ground = false): void {
    const { w, h } = this.roomSize;
    for (let i = 0; i < count; i++) {
      this.tick = (this.tick * 1664525 + 1013904223) >>> 0;
      const x = 8 + (this.tick % Math.max(1, w - 16));
      this.tick = (this.tick * 1664525 + 1013904223) >>> 0;
      const y = ground ? h - 12 : falling ? -8 : 16 + (this.tick % Math.max(1, h - 32));
      emitter.explode(1, x, y);
    }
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
