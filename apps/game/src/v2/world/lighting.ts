import type Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';
import { blendRainNight, isWeatherMode, WeatherFx, type WeatherMode } from './weather';

// Numeric constants verified against phaserjs/phaser@v4.2.1 so this module (and its
// jsdom test) never needs a runtime `phaser` import.
const WEBGL_RENDERER = 2; // src/const.js
const BLEND_ADD = 1; // src/renderer/BlendModes.js
const BLEND_MULTIPLY = 2;
const BLEND_ERASE = 17;

const ATLAS = 'world-0';
const MAX_GLOWS = 16;
const MAX_STEAM = 24;
const MAX_PARTICLES = 60;
const MAX_PARTICLES_REDUCED = 12;
const QUAD_MAX_ALPHA = 0.14;
const SHADOW_ALPHA = 0.28;

export const DEPTH_STEAM = 8200;
export const DEPTH_AMBIENT = 8500;
export const DEPTH_GLOW = 8600;
export const DEPTH_BURST = 9100;

export type TimeOfDayPhase = 'morning' | 'midday' | 'dusk' | 'evening' | 'night';
export type LightingMode = 'rendertexture' | 'quad';
// prettier-ignore
export type LightSource = { readonly x: number; readonly y: number; readonly kind: 'lantern' | 'stove' };
export type ShadowHandle = { readonly sprite: Phaser.GameObjects.Image };

// prettier-ignore
export const TOD_LIGHTING: Record<TimeOfDayPhase, { readonly color: number; readonly alpha: number }> = {
  morning: { color: 0xfcf2e3, alpha: 0.06 },
  midday: { color: 0xfff8eb, alpha: 0.0 },
  dusk: { color: 0xf2c8a2, alpha: 0.16 },
  evening: { color: 0x6b70a3, alpha: 0.36 },
  night: { color: 0x454a78, alpha: 0.48 },
};

export const GLOW_BASE_ALPHA = 0.28;
export const GLOW_PULSE_AMPLITUDE = 0.03;
export const GLOW_PULSE_HZ = 0.7;
export const GLOW_REDUCED_ALPHA = 0.2;

type Opts = { readonly quality: 'high' | 'low'; readonly reducedMotion: boolean };
type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
// prettier-ignore
type WeatherHook = {
  mode: () => WeatherMode; setWeather: (m: WeatherMode) => void; activeParticles: () => number;
  counts: () => { weather: number; ripples: number; lighting: number; total: number };
  burstSample: () => void;
};

/** Time-of-day tint overlay, additive light glows, cat shadows and pooled FX bursts. */
export class WorldLighting {
  private alive = true;
  private _mode: LightingMode = 'quad';
  private phase: TimeOfDayPhase = 'midday';
  private lights: readonly LightSource[] = [];
  private rt?: Phaser.GameObjects.RenderTexture;
  private quad?: Phaser.GameObjects.Rectangle;
  private glows: Phaser.GameObjects.Image[] = [];
  private shadows = new Set<ShadowHandle>();
  private steamEmitter?: Emitter;
  private coinEmitter?: Emitter;
  private heartEmitter?: Emitter;
  private readonly weather: WeatherFx;
  private readonly weatherHook: WeatherHook;
  private quality: 'high' | 'low';
  private readonly reducedMotion: boolean;

  // prettier-ignore
  constructor(private readonly scene: Phaser.Scene, private readonly worldSize: { readonly w: number; readonly h: number }, opts: Opts) {
    this.quality = opts.quality;
    this.reducedMotion = opts.reducedMotion;
    this.weather = new WeatherFx(scene, worldSize, {
      quality: opts.quality,
      reducedMotion: opts.reducedMotion,
      roomBudget: () => this.totalRoom(),
    });
    this.weatherHook = {
      mode: () => this.weather.getMode(),
      setWeather: (mode) => this.setWeather(mode),
      activeParticles: () => this.weather.getActiveParticleCount(),
      counts: () => ({
        weather: this.weather.getMainParticleCount(),
        ripples: this.weather.getRippleParticleCount(),
        lighting: this.lightingParticleCount(),
        total: this.getActiveParticleCount(),
      }),
      burstSample: () => {
        this.emitSteam(112, 48, 8);
        this.burstCoins(112, 96, 8);
        this.burstHearts(112, 80, 4);
      },
    };
    if (typeof window !== 'undefined')
      (window as unknown as { __nyanWeather?: unknown }).__nyanWeather = this.weatherHook;
    this.buildOverlay();
    this.redrawAmbient();
    this.createEmitters();
    scene.events.on('update', this.onUpdate, this);
  }

  get ready(): boolean {
    return this.alive;
  }
  get mode(): LightingMode {
    return this._mode;
  }
  get currentPhase(): TimeOfDayPhase {
    return this.phase;
  }
  get glowCount(): number {
    return this.glows.length;
  }
  get shadowCount(): number {
    return this.shadows.size;
  }
  get currentWeather(): WeatherMode {
    return this.weather.getMode();
  }

  setWeather(mode: WeatherMode): void {
    if (!isWeatherMode(mode)) return;
    const hadRain = this.currentWeather === 'rain';
    this.weather.setMode(mode);
    // Repaint on rain enter/leave (no lingering tint). Gameplay rolls/clock ToD are NN-G7.
    if ((hadRain || mode === 'rain') && this.phase !== 'morning' && this.phase !== 'midday')
      this.redrawAmbient();
  }

  setTimeOfDay(phase: TimeOfDayPhase): void {
    if (phase === this.phase || !Object.prototype.hasOwnProperty.call(TOD_LIGHTING, phase)) return;
    this.phase = phase;
    this.redrawAmbient();
  }

  setLights(lights: readonly LightSource[]): void {
    const next = lights.slice(0, MAX_GLOWS);
    const same =
      next.length === this.lights.length &&
      next.every((l, i) => {
        const o = this.lights[i]!;
        return o.x === l.x && o.y === l.y && o.kind === l.kind;
      });
    if (same) return;
    this.lights = next;
    this.rebuildGlows();
    this.redrawAmbient();
  }

  attachShadow(x: number, y: number, depth: number): ShadowHandle {
    const sprite = this.scene.add
      .image(Math.round(x), Math.round(y), ATLAS, 'fx/shadow_cat')
      .setDepth(depth - 0.15)
      .setAlpha(SHADOW_ALPHA);
    const handle: ShadowHandle = { sprite };
    this.shadows.add(handle);
    return handle;
  }

  updateShadow(handle: ShadowHandle, x: number, y: number, depth: number): void {
    handle.sprite.setPosition(Math.round(x), Math.round(y)).setDepth(depth - 0.15);
  }

  removeShadow(handle: ShadowHandle): void {
    if (this.shadows.delete(handle)) handle.sprite.destroy();
  }

  emitSteam(x: number, y: number, count = 4): number {
    const n = Math.min(
      this.effective(count),
      MAX_STEAM - this.aliveOf(this.steamEmitter),
      this.totalRoom(),
    );
    return this.explode(this.steamEmitter, n, x, y);
  }

  burstCoins(x: number, y: number, count = 6): number {
    return this.explode(this.coinEmitter, Math.min(this.effective(count), this.totalRoom()), x, y);
  }

  burstHearts(x: number, y: number, count = 2): number {
    return this.explode(this.heartEmitter, Math.min(this.effective(count), this.totalRoom()), x, y);
  }

  getActiveParticleCount(): number {
    return this.lightingParticleCount() + this.weather.getActiveParticleCount();
  }

  private lightingParticleCount(): number {
    return [this.steamEmitter, this.coinEmitter, this.heartEmitter].reduce(
      (n, e) => n + this.aliveOf(e),
      0,
    );
  }

  /** `quality` can flip after construction; swap RT <-> quad to match. */
  onViewportChange(vp: ViewportModel): void {
    if (!this.alive) return;
    this.quality = vp.quality;
    this.weather.onViewportChange(vp);
    if (this.desiredMode() !== this._mode) {
      this.destroyOverlay();
      this.buildOverlay();
      this.redrawAmbient();
    }
    this.applyGlowAlpha(this.scene.time?.now ?? 0);
  }

  destroy(): void {
    if (!this.alive) return;
    this.alive = false;
    this.scene.events.off('update', this.onUpdate, this);
    this.destroyOverlay();
    for (const g of this.glows) g.destroy();
    this.glows = [];
    for (const s of this.shadows) s.sprite.destroy();
    this.shadows.clear();
    this.steamEmitter?.destroy();
    this.coinEmitter?.destroy();
    this.heartEmitter?.destroy();
    this.steamEmitter = this.coinEmitter = this.heartEmitter = undefined;
    this.weather.destroy();
    if (typeof window !== 'undefined') {
      const win = window as unknown as { __nyanWeather?: unknown };
      if (win.__nyanWeather === this.weatherHook) delete win.__nyanWeather;
    }
  }

  private onUpdate(time: number, delta?: number): void {
    if (!this.alive) return;
    this.applyGlowAlpha(time);
    this.weather.update(time, delta ?? 16);
  }

  private applyGlowAlpha(time: number): void {
    this.glows.forEach((g, idx) =>
      g.setAlpha(
        this.reducedMotion
          ? GLOW_REDUCED_ALPHA
          : GLOW_BASE_ALPHA +
              GLOW_PULSE_AMPLITUDE *
                Math.sin(2 * Math.PI * GLOW_PULSE_HZ * (time / 1000) + idx * 1.1),
      ),
    );
  }

  private desiredMode(): LightingMode {
    return this.quality === 'high' && this.scene.game.renderer.type === WEBGL_RENDERER
      ? 'rendertexture'
      : 'quad';
  }

  private buildOverlay(): void {
    this._mode = this.desiredMode();
    const { w, h } = this.worldSize;
    if (this._mode === 'rendertexture') {
      this.rt = this.scene.add
        .renderTexture(0, 0, Math.ceil(w / 2), Math.ceil(h / 2))
        .setOrigin(0, 0)
        .setScale(2)
        .setDepth(DEPTH_AMBIENT)
        .setBlendMode(BLEND_MULTIPLY);
    } else {
      this.quad = this.scene.add
        .rectangle(0, 0, w, h, TOD_LIGHTING.midday.color, 0)
        .setOrigin(0, 0)
        .setDepth(DEPTH_AMBIENT);
    }
  }

  private destroyOverlay(): void {
    this.rt?.destroy();
    this.quad?.destroy();
    this.rt = undefined;
    this.quad = undefined;
  }

  private redrawAmbient(): void {
    let { color, alpha } = TOD_LIGHTING[this.phase];
    if (this.weather?.getMode() === 'rain' && ['dusk', 'evening', 'night'].includes(this.phase))
      ({ color, alpha } = blendRainNight(color, alpha));
    const rt = this.rt;
    if (rt) {
      rt.clear();
      if (alpha <= 0) {
        rt.render();
        rt.setVisible(false);
        return;
      }
      rt.fill(color, alpha);
      for (const l of this.lights)
        rt.stamp(ATLAS, 'fx/light_punch_96', l.x / 2, l.y / 2, {
          scale: l.kind === 'lantern' ? 0.5 : 1 / 3,
          originX: 0.5,
          originY: 0.5,
          blendMode: BLEND_ERASE,
        });
      rt.render();
      rt.setVisible(true);
      return;
    }
    const quad = this.quad;
    if (!quad) return;
    if (alpha <= 0) quad.setFillStyle(color, 0).setVisible(false);
    else quad.setFillStyle(color, Math.min(alpha, QUAD_MAX_ALPHA)).setVisible(true);
  }

  private rebuildGlows(): void {
    for (const g of this.glows) g.destroy();
    this.glows = this.lights.map((l) =>
      this.scene.add
        .image(
          Math.round(l.x),
          Math.round(l.y),
          ATLAS,
          l.kind === 'lantern' ? 'fx/glow_lantern_96' : 'fx/glow_stove_64',
        )
        .setBlendMode(BLEND_ADD)
        .setDepth(DEPTH_GLOW)
        .setAlpha(this.reducedMotion ? GLOW_REDUCED_ALPHA : GLOW_BASE_ALPHA),
    );
  }

  private createEmitters(): void {
    if (typeof this.scene.add.particles !== 'function') return;
    const make = (frames: string[], depth: number, extra: object): Emitter =>
      this.scene.add
        .particles(0, 0, ATLAS, {
          frame: frames,
          emitting: false,
          lifespan: 900,
          alpha: { start: 1, end: 0 },
          ...extra,
        })
        .setDepth(depth);
    this.steamEmitter = make(['fx/steam_0', 'fx/steam_1', 'fx/steam_2'], DEPTH_STEAM, {
      maxAliveParticles: MAX_STEAM,
      lifespan: 1400,
      speedY: { min: -18, max: -10 },
      speedX: { min: -4, max: 4 },
    });
    this.coinEmitter = make(['fx/coin_0', 'fx/coin_1', 'fx/coin_2', 'fx/coin_3'], DEPTH_BURST, {
      speed: { min: 30, max: 70 },
      angle: { min: 230, max: 310 },
      gravityY: 120,
    });
    this.heartEmitter = make(['fx/heart_0', 'fx/heart_1'], DEPTH_BURST, {
      speedY: { min: -30, max: -18 },
      speedX: { min: -8, max: 8 },
    });
  }

  private effective(count: number): number {
    return this.reducedMotion ? Math.max(1, Math.round(count * 0.25)) : count;
  }

  private totalRoom(): number {
    const cap = this.reducedMotion ? MAX_PARTICLES_REDUCED : MAX_PARTICLES;
    return Math.max(0, cap - this.getActiveParticleCount());
  }

  private aliveOf(e: Emitter | undefined): number {
    return e?.getAliveParticleCount() ?? 0;
  }

  private explode(e: Emitter | undefined, n: number, x: number, y: number): number {
    const count = Math.max(0, n);
    if (!e || count <= 0) return 0;
    e.explode(count, Math.round(x), Math.round(y));
    return count;
  }
}
