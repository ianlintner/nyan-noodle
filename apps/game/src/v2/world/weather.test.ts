import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';
import { WorldLighting } from './lighting';
import {
  blendRainNight,
  DEPTH_WEATHER,
  RAIN_NIGHT_TINT,
  WeatherFx,
  type WeatherMode,
} from './weather';

type Obj = Record<string, ReturnType<typeof vi.fn>> & { args: unknown[]; alpha: number };
type TestEmitter = Obj & { alive: number; lifespan: number; advance?: () => void };

function chainable(args: unknown[] = [], extra: Record<string, unknown> = {}): Obj {
  const o = { args, alpha: 1, ...extra } as Obj;
  for (const m of [
    'setOrigin',
    'setScale',
    'setDepth',
    'setBlendMode',
    'setVisible',
    'setPosition',
    'setFillStyle',
  ])
    o[m] = vi.fn(() => o);
  o.setAlpha = vi.fn((a: number) => {
    o.alpha = a;
    return o;
  });
  o.destroy = vi.fn();
  return o;
}

/** Emitter stub: explode() increments alive; advance() expires particles. */
function makeEmitter(): TestEmitter {
  const e = chainable([], { alive: 0, lifespan: 1400 }) as TestEmitter;
  e.getAliveParticleCount = vi.fn(() => e.alive);
  e.explode = vi.fn((n: number) => {
    e.alive += n;
  });
  e.advance = vi.fn(() => {
    e.alive = 0;
  });
  return e;
}

function makeScene() {
  const listeners = new Map<string, (...a: unknown[]) => void>();
  const emitters: TestEmitter[] = [];
  const scene = {
    game: { renderer: { type: 2 } },
    time: { now: 0 },
    events: {
      on: vi.fn((name: string, fn: (...a: unknown[]) => void, ctx?: object) =>
        listeners.set(name, fn.bind(ctx)),
      ),
      off: vi.fn((name: string) => listeners.delete(name)),
    },
    add: {
      renderTexture: vi.fn((...args: unknown[]) => {
        const rt = chainable(args);
        Object.assign(rt, { clear: vi.fn(), fill: vi.fn(), stamp: vi.fn(), render: vi.fn() });
        return rt;
      }),
      rectangle: vi.fn((...args: unknown[]) => chainable(args)),
      image: vi.fn((...args: unknown[]) => chainable(args)),
      particles: vi.fn((...args: unknown[]) => {
        const e = makeEmitter();
        e.args = args;
        emitters.push(e);
        return e;
      }),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, raw: scene, listeners, emitters };
}

const WORLD = { w: 224, h: 256 };
const vp = (quality: 'high' | 'low') => ({ quality }) as ViewportModel;
const fx = (
  opts: {
    quality?: 'high' | 'low';
    reduced?: boolean;
    budget?: () => number;
  } = {},
) => {
  const m = makeScene();
  const w = new WeatherFx(m.scene, WORLD, {
    quality: opts.quality ?? 'high',
    reducedMotion: opts.reduced ?? false,
    roomBudget: opts.budget ?? (() => 60),
  });
  return { ...m, w };
};
/** Advance the accumulator with fresh particles so caps can be observed. */
const step = (w: WeatherFx, m: ReturnType<typeof fx>, ms: number) => {
  for (const e of m.emitters) e.advance!();
  w.update(0, ms);
};

beforeEach(() => {
  if (typeof window !== 'undefined')
    delete (window as unknown as { __nyanWeather?: unknown }).__nyanWeather;
});

describe('blendRainNight', () => {
  it('blends RGB 50% toward 0x5b6fa6 and lifts alpha by 0.06 to 0.54', () => {
    expect(RAIN_NIGHT_TINT).toBe(0x5b6fa6);
    expect(blendRainNight(0xfcf2e3, 0.06)).toEqual({
      color: 0xacb1c5,
      alpha: 0.12,
    });
    expect(blendRainNight(0x454a78, 0.48).alpha).toBeCloseTo(0.54, 6);
    expect(blendRainNight(0x454a78, 0.9).alpha).toBe(0.54);
    expect(blendRainNight(0xfff8eb, 0).color).toBe(0xadb4c9);
  });
});

describe('WeatherFx lifecycle', () => {
  it('pins the NN-A2.5 card depth (8700), overriding the older stylebook 8200 row', () => {
    expect(DEPTH_WEATHER).toBe(8700); // card contract; stylebook 7.1 says 8200
    expect(DEPTH_WEATHER).toBeGreaterThan(8600); // DEPTH_GLOW
  });

  it('creates zero emitters until the first non-clear mode', () => {
    const m = fx();
    expect(m.emitters).toHaveLength(0);
    expect(m.w.getMode()).toBe('clear');
    m.w.update(0, 1000);
    expect(m.emitters).toHaveLength(0);
    m.w.setMode('rain');
    expect(m.emitters).toHaveLength(2);
    const cfg = (e: TestEmitter) => (e.args as unknown[])[3] as Record<string, unknown>;
    expect(cfg(m.emitters[0]!).emitting).toBe(false);
    expect(m.emitters[0]!.setDepth).toHaveBeenCalledWith(DEPTH_WEATHER);
    expect(cfg(m.emitters[1]!).frame).toEqual([
      'fx/rain_ripple_0',
      'fx/rain_ripple_1',
      'fx/rain_ripple_2',
    ]);
    m.w.setMode('clear');
    expect(m.emitters[0]!.destroy).toHaveBeenCalled();
    expect(m.emitters[1]!.destroy).toHaveBeenCalled();
    expect(
      m.emitters.every((e) => (e.destroy as ReturnType<typeof vi.fn>).mock.calls.length > 0),
    ).toBe(true);
    expect(m.w.getActiveParticleCount()).toBe(0);
  });

  it.each<WeatherMode>(['rain', 'petals', 'leaves', 'snow', 'fireflies'])(
    'spawns in %s mode with the right frames and depth',
    (mode) => {
      const m = fx();
      m.w.setMode(mode);
      const cfg = (m.emitters[0]!.args as unknown[])[3] as { frame: string[]; blendMode?: number };
      expect(m.w.getMode()).toBe(mode);
      expect(cfg.frame.length).toBeGreaterThan(0);
      if (mode === 'fireflies') {
        expect(cfg.blendMode).toBe(1);
        expect(m.emitters[0]!.setDepth).toHaveBeenCalledWith(8600);
      } else {
        expect(m.emitters[0]!.setDepth).toHaveBeenCalledWith(DEPTH_WEATHER);
      }
      step(m.w, m, 400);
      expect(m.w.getMainParticleCount()).toBeGreaterThan(0);
    },
  );

  it('tears down and recreates emitters when the mode changes', () => {
    const m = fx();
    m.w.setMode('petals');
    const first = m.emitters[0]!;
    m.w.setMode('snow');
    expect(first.destroy).toHaveBeenCalled();
    expect(m.emitters).toHaveLength(2);
    expect(((m.emitters[1]!.args as unknown[])[3] as { frame: string[] }).frame).toEqual([
      'fx/snow_0',
      'fx/snow_1',
    ]);
  });

  it('never exceeds caps and starts ripples on their own clock at 16ms steps', () => {
    const m = fx();
    m.w.setMode('rain');
    for (let t = 0; t < 60; t++) {
      if (t % 5 === 0 && t > 20) for (const e of m.emitters) e.advance!();
      m.w.update(t * 16, 16);
      if (t === 19) expect(m.w.getRippleParticleCount()).toBeGreaterThan(0);
      expect(m.w.getMainParticleCount()).toBeLessThanOrEqual(45);
      expect(m.w.getRippleParticleCount()).toBeLessThanOrEqual(10);
      expect(m.w.getActiveParticleCount()).toBeLessThanOrEqual(60);
    }
  });

  it('respects a tight roomBudget() from the owning WorldLighting', () => {
    const m = fx({ budget: () => Math.max(0, 2 - m.w.getActiveParticleCount()) });
    m.w.setMode('snow');
    step(m.w, m, 1000);
    expect(m.w.getActiveParticleCount()).toBeLessThanOrEqual(2);
  });
});

describe('quality and reducedMotion caps', () => {
  it('halves mode caps and drops ripples on quality=low', () => {
    const m = fx();
    m.w.setMode('rain');
    m.w.onViewportChange(vp('low'));
    for (const e of m.emitters) e.advance!();
    m.w.update(0, 5000);
    expect(m.w.getMainParticleCount()).toBeLessThanOrEqual(22);
    expect(m.w.getRippleParticleCount()).toBe(0);
    // Switching back to high restores the ripple emitter.
    m.w.onViewportChange(vp('high'));
    expect(m.emitters[0]!.destroy).toHaveBeenCalled();
    expect(m.w.getMode()).toBe('rain');
  });

  it.each<Exclude<WeatherMode, 'clear'>>(['rain', 'petals', 'leaves', 'snow', 'fireflies'])(
    'rebuilds %s emitters on every quality flip so the halved cap takes effect',
    (mode) => {
      const m = fx();
      m.w.setMode(mode);
      const original = m.emitters[0]!;
      m.w.onViewportChange(vp('low'));
      expect(original.destroy).toHaveBeenCalled();
      expect(m.w.getMode()).toBe(mode);
      expect(m.emitters.at(-1)).not.toBe(original);
      // ripples are high-only; a low-quality rain rebuild adds only the main emitter
      if (mode === 'rain') expect(m.emitters.length).toBe(3); // 2 original + 1 new
      for (const e of m.emitters) e.advance!();
      m.w.update(0, 5000);
      const lowCap = { rain: 22, petals: 10, leaves: 10, snow: 12, fireflies: 6 }[mode];
      expect(m.w.getMainParticleCount()).toBeLessThanOrEqual(lowCap);
      expect(m.w.getMainParticleCount()).toBeGreaterThan(0);
      const lowEmitter = m.emitters.at(-1)!;
      m.w.onViewportChange(vp('high'));
      expect(lowEmitter.destroy).toHaveBeenCalled();
      expect(m.w.getMode()).toBe(mode);
      expect(m.emitters.at(-1)).not.toBe(lowEmitter);
    },
  );

  it('caps at 12, spawns at 0.25x and uses gentle vertical rain, no ripples', () => {
    const m = fx({ reduced: true });
    m.w.setMode('rain');
    expect(m.emitters).toHaveLength(1);
    const cfg = (m.emitters[0]!.args as unknown[])[3] as {
      speedX: { min: number; max: number };
      speedY: { min: number; max: number };
    };
    expect(cfg.speedX).toEqual({ min: 0, max: 0 });
    expect(cfg.speedY.max).toBeLessThanOrEqual(110);
    step(m.w, m, 16);
    expect(m.w.getMainParticleCount()).toBe(0);
    step(m.w, m, 192); // interval 48ms * 4 = 192ms
    expect(m.w.getMainParticleCount()).toBeGreaterThan(0);
    expect(m.w.getRippleParticleCount()).toBe(0);
    for (let t = 0; t < 100; t++) m.w.update(t * 200, 200);
    expect(m.w.getActiveParticleCount()).toBeLessThanOrEqual(12);
  });
});

describe('WorldLighting composition', () => {
  it('keeps three legacy emitters until setWeather is called', () => {
    const m = makeScene();
    const l = new WorldLighting(m.scene, WORLD, { quality: 'high', reducedMotion: false });
    expect(m.emitters).toHaveLength(3);
    expect(l.currentWeather).toBe('clear');
    l.setWeather('rain');
    expect(m.emitters).toHaveLength(5);
    expect(l.getActiveParticleCount()).toBe(0);
    m.listeners.get('update')!(16, 100);
    m.listeners.get('update')!(32, 100);
    expect(l.getActiveParticleCount()).toBeGreaterThan(0);
    l.destroy();
  });

  it('enforces the 60-particle global cap when lighting bursts FIRST', () => {
    const m = makeScene();
    const l = new WorldLighting(m.scene, WORLD, { quality: 'high', reducedMotion: false });
    // Fill lighting first, so weather must spawn only into the remaining room.
    l.emitSteam(0, 0, 100);
    l.burstCoins(0, 0, 100);
    l.burstHearts(0, 0, 100);
    l.setWeather('rain');
    for (let t = 0; t < 40; t++) {
      if (t % 4 === 0) for (const e of m.emitters.slice(3)) e.advance!();
      m.listeners.get('update')!(t * 16, 16);
      expect(l.getActiveParticleCount()).toBeLessThanOrEqual(60);
    }
    m.listeners.get('update')!(1000, 5000); // large catch-up tick
    expect(l.getActiveParticleCount()).toBeLessThanOrEqual(60);
    l.destroy();
  });

  it('applies the rain-night tint only on dusky phases', () => {
    const m = makeScene();
    const rt = { fill: vi.fn(), clear: vi.fn(), stamp: vi.fn(), render: vi.fn() };
    m.raw.add.renderTexture = vi.fn(() => chainable([], rt)) as never;
    const l = new WorldLighting(m.scene, WORLD, { quality: 'high', reducedMotion: false });
    const canvas = m.raw.add.renderTexture as unknown as ReturnType<typeof vi.fn>;
    const overlay = canvas.mock.results[0]!.value as Obj;
    l.setWeather('rain');
    l.setTimeOfDay('dusk');
    expect(overlay.fill).toHaveBeenLastCalledWith(blendRainNight(0xf2c8a2, 0.16).color, 0.22);
    l.setTimeOfDay('midday');
    expect(overlay.setVisible).toHaveBeenLastCalledWith(false);
    l.destroy();
  });

  it('restores the base ambient tint when leaving rain at night', () => {
    const m = makeScene();
    const rt = { fill: vi.fn(), clear: vi.fn(), stamp: vi.fn(), render: vi.fn() };
    m.raw.add.renderTexture = vi.fn(() => chainable([], rt)) as never;
    const l = new WorldLighting(m.scene, WORLD, { quality: 'high', reducedMotion: false });
    const canvas = m.raw.add.renderTexture as unknown as ReturnType<typeof vi.fn>;
    const overlay = canvas.mock.results[0]!.value as Obj;
    l.setTimeOfDay('night');
    const baseNight = [...(overlay.fill as ReturnType<typeof vi.fn>).mock.calls].at(-1);
    l.setWeather('rain');
    const rainyNight = [...(overlay.fill as ReturnType<typeof vi.fn>).mock.calls].at(-1);
    expect(rainyNight).toEqual([
      blendRainNight(baseNight![0] as number, baseNight![1] as number).color,
      0.54,
    ]);
    l.setWeather('clear');
    expect(l.currentWeather).toBe('clear');
    expect([...(overlay.fill as ReturnType<typeof vi.fn>).mock.calls].at(-1)).toEqual(baseNight);
    l.destroy();
  });

  it('exposes a reference-identity-guarded __nyanWeather hook, cleaned on destroy', () => {
    const m = makeScene();
    const l = new WorldLighting(m.scene, WORLD, { quality: 'high', reducedMotion: false });
    const win = window as unknown as {
      __nyanWeather?: {
        mode: () => WeatherMode;
        setWeather: (m: WeatherMode) => void;
        activeParticles: () => number;
        counts: () => { weather: number; ripples: number; lighting: number; total: number };
        burstSample: () => void;
      };
    };
    const hook = win.__nyanWeather!;
    expect(typeof hook.mode).toBe('function');
    expect(hook.mode()).toBe('clear');
    hook.setWeather('rain');
    expect(hook.mode()).toBe('rain');
    expect(hook.activeParticles()).toBe(0);
    hook.burstSample();
    m.listeners.get('update')!(16, 500);
    const counts = hook.counts() as {
      weather: number;
      ripples: number;
      lighting: number;
      total: number;
    };
    expect(counts.weather).toBeGreaterThan(0);
    expect(counts.lighting).toBeGreaterThan(0);
    expect(counts.total).toBeLessThanOrEqual(60);
    expect(counts.total).toBe(counts.weather + counts.ripples + counts.lighting);
    // A newer instance's hook must survive the older instance's destroy().
    const m2 = makeScene();
    const newer = new WorldLighting(m2.scene, WORLD, { quality: 'high', reducedMotion: false });
    void newer;
    expect((window as unknown as { __nyanWeather?: unknown }).__nyanWeather).not.toBe(hook);
    l.destroy();
    expect(win.__nyanWeather).not.toBeUndefined();
    // The old hook did own the reference at its own install time; cleanup only
    // deletes a matching reference, never one installed later.
    const m3 = makeScene();
    const third = new WorldLighting(m3.scene, WORLD, { quality: 'high', reducedMotion: false });
    third.destroy();
    expect(win.__nyanWeather).toBeUndefined();
  });

  it('keeps a newer hook when an older lighting instance is destroyed last', () => {
    const firstScene = makeScene();
    const first = new WorldLighting(firstScene.scene, WORLD, {
      quality: 'high',
      reducedMotion: false,
    });
    const firstHook = (window as unknown as { __nyanWeather?: unknown }).__nyanWeather;
    const secondScene = makeScene();
    const second = new WorldLighting(secondScene.scene, WORLD, {
      quality: 'high',
      reducedMotion: false,
    });
    const secondHook = (window as unknown as { __nyanWeather?: unknown }).__nyanWeather;
    expect(secondHook).not.toBe(firstHook);
    second.destroy();
    expect((window as unknown as { __nyanWeather?: unknown }).__nyanWeather).toBeUndefined();
    first.destroy(); // must not resurrect or clobber anything
    expect((window as unknown as { __nyanWeather?: unknown }).__nyanWeather).toBeUndefined();
    void firstHook;
  });
});
