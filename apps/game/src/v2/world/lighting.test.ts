import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';
import {
  GLOW_BASE_ALPHA,
  GLOW_PULSE_AMPLITUDE,
  GLOW_REDUCED_ALPHA,
  TOD_LIGHTING,
  WorldLighting,
  type LightSource,
} from './lighting';
import { isWeatherMode, WEATHER_MODES } from './weather';

type Obj = Record<string, ReturnType<typeof vi.fn>> & { args: unknown[]; alpha: number };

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

function makeEmitter(): Obj & { alive: number } {
  const e = chainable([], { alive: 0 }) as Obj & { alive: number };
  e.getAliveParticleCount = vi.fn(() => e.alive);
  e.explode = vi.fn((n: number) => {
    e.alive += n;
  });
  return e;
}

function makeScene(rendererType = 2) {
  const listeners = new Map<string, (...a: unknown[]) => void>();
  const rts: Obj[] = [];
  const quads: Obj[] = [];
  const images: Obj[] = [];
  const emitters: (Obj & { alive: number })[] = [];
  const scene = {
    game: { renderer: { type: rendererType } },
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
        rt.clear = vi.fn();
        rt.fill = vi.fn();
        rt.stamp = vi.fn();
        rt.render = vi.fn();
        rts.push(rt);
        return rt;
      }),
      rectangle: vi.fn((...args: unknown[]) => {
        const q = chainable(args);
        quads.push(q);
        return q;
      }),
      image: vi.fn((...args: unknown[]) => {
        const i = chainable(args);
        images.push(i);
        return i;
      }),
      particles: vi.fn((...args: unknown[]) => {
        const e = makeEmitter();
        e.args = args;
        emitters.push(e);
        return e;
      }),
    },
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    raw: scene,
    listeners,
    rts,
    quads,
    images,
    emitters,
  };
}

const WORLD = { w: 224, h: 256 };
const LIGHTS: LightSource[] = [
  { x: 56, y: 48, kind: 'lantern' },
  { x: 112, y: 48, kind: 'stove' },
  { x: 168, y: 48, kind: 'lantern' },
];
const make = (over: { renderer?: number; quality?: 'high' | 'low'; reduced?: boolean } = {}) => {
  const m = makeScene(over.renderer);
  const l = new WorldLighting(m.scene, WORLD, {
    quality: over.quality ?? 'high',
    reducedMotion: over.reduced ?? false,
  });
  return { ...m, l };
};

describe('WorldLighting modes', () => {
  it('uses a half-res RenderTexture on WebGL + high quality, hidden at midday', () => {
    const { l, rts, quads } = make();
    expect(l.ready).toBe(true);
    expect(l.mode).toBe('rendertexture');
    expect(l.currentPhase).toBe('midday');
    expect(quads).toHaveLength(0);
    const rt = rts[0]!;
    expect(rt.args).toEqual([0, 0, 112, 128]);
    expect(rt.setOrigin).toHaveBeenCalledWith(0, 0);
    expect(rt.setScale).toHaveBeenCalledWith(2);
    expect(rt.setDepth).toHaveBeenCalledWith(8500);
    expect(rt.setBlendMode).toHaveBeenCalledWith(2);
    expect(rt.setVisible).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ['canvas renderer', { renderer: 1 }],
    ['low quality', { quality: 'low' as const }],
  ])('falls back to a flat quad on %s', (_n, over) => {
    const { l, rts, quads } = make(over);
    expect(l.mode).toBe('quad');
    expect(rts).toHaveLength(0);
    expect(quads[0]!.setOrigin).toHaveBeenCalledWith(0, 0);
    expect(quads[0]!.setDepth).toHaveBeenCalledWith(8500);
    expect(quads[0]!.setVisible).toHaveBeenLastCalledWith(false);
    l.setTimeOfDay('night');
    expect(quads[0]!.setFillStyle).toHaveBeenLastCalledWith(TOD_LIGHTING.night.color, 0.14);
    expect(quads[0]!.setVisible).toHaveBeenLastCalledWith(true);
    l.setTimeOfDay('dusk');
    expect(quads[0]!.setFillStyle).toHaveBeenLastCalledWith(TOD_LIGHTING.dusk.color, 0.14);
    l.setTimeOfDay('morning');
    expect(quads[0]!.setFillStyle).toHaveBeenLastCalledWith(TOD_LIGHTING.morning.color, 0.06);
  });
});

describe('ambient redraw', () => {
  it('stamps half-res erase punches then renders, with zero ReadPixels', () => {
    const { l, rts } = make();
    l.setLights(LIGHTS);
    l.setTimeOfDay('dusk');
    const rt = rts[0]!;
    expect(rt.clear).toHaveBeenCalled();
    expect(rt.fill).toHaveBeenLastCalledWith(TOD_LIGHTING.dusk.color, TOD_LIGHTING.dusk.alpha);
    const stamps = rt.stamp!.mock.calls.slice(-3);
    expect(stamps[0]).toEqual([
      'world-0',
      'fx/light_punch_96',
      28,
      24,
      { scale: 0.5, originX: 0.5, originY: 0.5, blendMode: 17 },
    ]);
    expect(stamps[1]).toEqual([
      'world-0',
      'fx/light_punch_96',
      56,
      24,
      { scale: 1 / 3, originX: 0.5, originY: 0.5, blendMode: 17 },
    ]);
    expect(rt.render).toHaveBeenCalled();
    expect(rt.setVisible).toHaveBeenLastCalledWith(true);
    // No pixel readback API is touched on the mock (would throw if it existed).
    expect(Object.keys(rt).some((k) => /readpixel|snapshot/i.test(k))).toBe(false);
  });

  it('redraws only when the phase or the lights change', () => {
    const { l, rts } = make();
    l.setLights(LIGHTS);
    l.setTimeOfDay('night');
    const rt = rts[0]!;
    const fills = rt.fill!.mock.calls.length;
    l.setTimeOfDay('night');
    l.setLights([...LIGHTS]);
    expect(rt.fill!.mock.calls.length).toBe(fills);
    l.setLights(LIGHTS.slice(0, 2));
    expect(rt.fill!.mock.calls.length).toBe(fills + 1);
  });

  it('clears and hides the RT when returning to midday', () => {
    const { l, rts } = make();
    l.setTimeOfDay('evening');
    l.setTimeOfDay('midday');
    expect(rts[0]!.setVisible).toHaveBeenLastCalledWith(false);
    expect(rts[0]!.clear).toHaveBeenCalled();
  });
});

describe('glows and shadows', () => {
  it('builds ADD glows from world-0 fx frames, capped at 16', () => {
    const { l, images } = make();
    l.setLights(LIGHTS);
    expect(l.glowCount).toBe(3);
    expect(images.map((i) => i.args)).toEqual([
      [56, 48, 'world-0', 'fx/glow_lantern_96'],
      [112, 48, 'world-0', 'fx/glow_stove_64'],
      [168, 48, 'world-0', 'fx/glow_lantern_96'],
    ]);
    for (const g of images) {
      expect(g.setBlendMode).toHaveBeenCalledWith(1);
      expect(g.setDepth).toHaveBeenCalledWith(8600);
    }
    l.setLights(Array.from({ length: 40 }, (_, i) => ({ x: i, y: 0, kind: 'lantern' as const })));
    expect(l.glowCount).toBe(16);
  });

  it('pulses 0.28 ± 0.03 at 0.7 Hz, or holds 0.20 under reduced motion', () => {
    const a = make();
    a.l.setLights(LIGHTS);
    const tick = a.listeners.get('update')!;
    for (let t = 0; t < 4000; t += 97) {
      tick(t, 16);
      for (const g of a.images) {
        expect(g.alpha).toBeGreaterThanOrEqual(GLOW_BASE_ALPHA - GLOW_PULSE_AMPLITUDE - 1e-9);
        expect(g.alpha).toBeLessThanOrEqual(GLOW_BASE_ALPHA + GLOW_PULSE_AMPLITUDE + 1e-9);
      }
    }
    tick(0, 16);
    expect(a.images[0]!.alpha).toBeCloseTo(GLOW_BASE_ALPHA, 6);
    tick(1000 / 0.7 / 4, 16); // quarter period: sine peak
    expect(a.images[0]!.alpha).toBeCloseTo(GLOW_BASE_ALPHA + GLOW_PULSE_AMPLITUDE, 6);

    const b = make({ reduced: true });
    b.l.setLights(LIGHTS);
    b.listeners.get('update')!(250, 16);
    for (const g of b.images) expect(g.alpha).toBe(GLOW_REDUCED_ALPHA);
  });

  it('attaches, moves and removes cat shadows with full atlas keys', () => {
    const { l, images } = make();
    const h = l.attachShadow(10.4, 20.6, 100);
    expect(images[0]!.args).toEqual([10, 21, 'world-0', 'fx/shadow_cat']);
    expect(h.sprite).toBe(images[0]);
    expect(images[0]!.setDepth).toHaveBeenCalledWith(99.85);
    expect(images[0]!.setAlpha).toHaveBeenCalledWith(0.28);
    expect(l.shadowCount).toBe(1);
    l.updateShadow(h, 30.2, 40.7, 120);
    expect(images[0]!.setPosition).toHaveBeenCalledWith(30, 41);
    l.removeShadow(h);
    expect(l.shadowCount).toBe(0);
    expect(images[0]!.destroy).toHaveBeenCalled();
  });
});

describe('particles', () => {
  it('creates three paused emitters on world-0 at the pinned depths', () => {
    const { emitters } = make();
    expect(emitters).toHaveLength(3);
    const [steam, coin, heart] = emitters;
    const cfg = (e: Obj) => (e.args as [number, number, string, { frame: string[] }])[3];
    expect((steam!.args as unknown[])[2]).toBe('world-0');
    expect(cfg(steam!).frame).toEqual(['fx/steam_0', 'fx/steam_1', 'fx/steam_2']);
    expect(cfg(coin!).frame).toEqual(['fx/coin_0', 'fx/coin_1', 'fx/coin_2', 'fx/coin_3']);
    expect(cfg(heart!).frame).toEqual(['fx/heart_0', 'fx/heart_1']);
    expect(steam!.setDepth).toHaveBeenCalledWith(8200);
    expect(coin!.setDepth).toHaveBeenCalledWith(9100);
    expect(heart!.setDepth).toHaveBeenCalledWith(9100);
    expect((cfg(steam!) as unknown as { maxAliveParticles: number }).maxAliveParticles).toBe(24);
  });

  it('returns emitted counts and enforces the 24 steam / 60 total caps', () => {
    const { l, emitters } = make();
    expect(l.emitSteam(10.4, 20.6)).toBe(4);
    expect(emitters[0]!.explode).toHaveBeenCalledWith(4, 10, 21);
    expect(l.emitSteam(0, 0, 100)).toBe(20);
    expect(l.emitSteam(0, 0, 5)).toBe(0);
    expect(l.burstCoins(0, 0)).toBe(6);
    expect(l.burstCoins(0, 0, 100)).toBe(60 - 24 - 6);
    expect(l.burstHearts(0, 0)).toBe(0);
    expect(l.getActiveParticleCount()).toBe(60);
  });

  it('shrinks counts by 0.25 (min 1) and caps at 12 total under reduced motion', () => {
    const { l } = make({ reduced: true });
    expect(l.burstHearts(0, 0, 2)).toBe(1);
    expect(l.burstCoins(0, 0, 6)).toBe(2);
    expect(l.emitSteam(0, 0, 4)).toBe(1);
    expect(l.burstCoins(0, 0, 400)).toBe(12 - 4);
    expect(l.getActiveParticleCount()).toBe(12);
    expect(l.burstHearts(0, 0, 2)).toBe(0);
  });

  it('ignores invalid weather modes and stays inert after destroy', () => {
    const { l, emitters } = make();
    l.setWeather('rain');
    expect(emitters.length).toBeGreaterThan(3); // lazy weather emitters created
    l.setWeather('bogus' as never);
    expect(l.currentWeather).toBe('rain');
    const afterInvalid = emitters.length;
    l.destroy();
    l.setWeather('snow');
    expect(emitters).toHaveLength(afterInvalid); // disposed setter allocates nothing
  });

  it('derives the mode whitelist from one tuple and rejects unknown ToD phases', () => {
    expect(WEATHER_MODES).toEqual(['clear', 'rain', 'petals', 'leaves', 'snow', 'fireflies']);
    for (const mode of WEATHER_MODES) expect(isWeatherMode(mode)).toBe(true);
    expect(isWeatherMode('bogus')).toBe(false);
    expect(isWeatherMode(null)).toBe(false);
    const { l } = make();
    l.setTimeOfDay('night');
    l.setTimeOfDay('bogus' as never);
    expect(l.currentPhase).toBe('night');
  });
});

describe('viewport changes and teardown', () => {
  const vp = (quality: 'high' | 'low') => ({ quality }) as ViewportModel;

  it('swaps RT <-> quad cleanly and keeps the phase', () => {
    const { l, rts, quads } = make();
    l.setLights(LIGHTS);
    l.setTimeOfDay('night');
    l.onViewportChange(vp('low'));
    expect(l.mode).toBe('quad');
    expect(rts[0]!.destroy).toHaveBeenCalled();
    expect(quads).toHaveLength(1);
    expect(quads[0]!.setFillStyle).toHaveBeenLastCalledWith(TOD_LIGHTING.night.color, 0.14);
    expect(l.currentPhase).toBe('night');
    l.onViewportChange(vp('low'));
    expect(quads).toHaveLength(1);
    l.onViewportChange(vp('high'));
    expect(l.mode).toBe('rendertexture');
    expect(quads[0]!.destroy).toHaveBeenCalled();
    expect(rts).toHaveLength(2);
    expect(rts[1]!.fill).toHaveBeenLastCalledWith(TOD_LIGHTING.night.color, 0.48);
    expect(rts[1]!.stamp).toHaveBeenCalledTimes(3);
    expect(l.glowCount).toBe(3);
  });

  it('destroy releases everything and unsubscribes', () => {
    const { l, raw, rts, images, emitters } = make();
    l.setLights(LIGHTS);
    l.attachShadow(1, 1, 5);
    l.destroy();
    expect(l.ready).toBe(false);
    expect(raw.events.off).toHaveBeenCalledWith('update', expect.any(Function), l);
    expect(rts[0]!.destroy).toHaveBeenCalled();
    for (const i of images) expect(i.destroy).toHaveBeenCalled();
    for (const e of emitters) expect(e.destroy).toHaveBeenCalled();
    expect(l.glowCount).toBe(0);
    expect(l.shadowCount).toBe(0);
    l.destroy();
  });
});
