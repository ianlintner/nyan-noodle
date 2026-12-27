/** WorldScene wiring: room rebuilds, effects, celebration and the phone camera. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSimState, type ShopTierId } from '@nyan-noodle/sim';

vi.mock('phaser', () => ({
  default: { Scene: class {}, Loader: { Events: { COMPLETE: 'complete' } }, Display: {} },
}));

import { computeViewport, NO_INSETS, ROOM_SIZES } from '../boot/viewport';
import { DEFAULT_CHOICE, LiveBridge, type SaveV2File } from '../meta/liveBridge';
import { DEPTH_BURST, DEPTH_GLOW, DEPTH_STEAM } from './lighting';
import { WorldScene } from './WorldScene';

type Fake = {
  x: number;
  y: number;
  depth: number;
  frame?: string;
  destroyed: boolean;
  bursts: { n: number; x: number; y: number }[];
  [method: string]: unknown;
};
type Room = {
  scene: WorldScene;
  bridge: LiveBridge;
  /** Objects on screen now. */
  live: () => Fake[];
  /** Everything ever burst, in order, whichever lighting it came from. */
  bursts: (depth: number) => { n: number; x: number; y: number }[];
  view: () => { x: number; y: number; w: number; h: number };
  step: (ticks?: number) => void;
};
type LightingHook = {
  phase: () => string;
  setTimeOfDay: (p: string) => void;
  glows: () => number;
  shadows: () => number;
};
const lights = (): LightingHook =>
  (window as unknown as { __nyanLighting: LightingHook }).__nyanLighting;

function open(
  tier: ShopTierId,
  size: readonly [number, number, number] = [1920, 1080, 1],
  reducedMotion = false,
): Room {
  const all: Fake[] = [];
  const make = (x = 0, y = 0, frame?: string): Fake => {
    const o = { x, y, frame, depth: 0, destroyed: false, bursts: [] } as unknown as Fake;
    const use = (): void => {
      if (o.destroyed) throw new Error(`used after destroy: ${frame ?? 'object'}`);
    };
    const chain =
      (fn: (...a: never[]) => void = () => {}) =>
      (...a: never[]) => {
        use();
        fn(...a);
        return o;
      };
    for (const m of 'setOrigin setScale setBlendMode setVisible setFillStyle setAlpha setTint setTexture setSize clear fill stamp render'.split(
      ' ',
    ))
      o[m] = chain();
    o.setPosition = chain((nx: number, ny: number) => ((o.x = nx), (o.y = ny)));
    o.setDepth = chain((d: number) => (o.depth = d));
    o.getAliveParticleCount = () => 0;
    o.explode = chain((n: number, bx: number, by: number) => o.bursts.push({ n, x: bx, y: by }));
    o.destroy = () => (o.destroyed = true);
    all.push(o);
    return o;
  };
  const vp = computeViewport(...size, NO_INSETS);
  const bridge = new LiveBridge({ v2: true, seed: 42 } as never, { previewRoom: tier });
  const registry = new Map<string, unknown>([
    ['v2Viewport', vp],
    ['v2Bridge', bridge],
    ['v2Flags', { reducedMotion }],
  ]);
  const camera = { zoom: 1, scrollX: 0, scrollY: 0, x: 0, y: 0, width: 0, height: 0 };
  const main = Object.assign(camera, {
    setViewport: (x: number, y: number, width: number, height: number) =>
      Object.assign(camera, { x, y, width, height }),
    setOrigin: () => camera,
    setZoom: (zoom: number) => Object.assign(camera, { zoom }),
    setScroll: (scrollX: number, scrollY: number) => Object.assign(camera, { scrollX, scrollY }),
  });
  const scene = Object.assign(new WorldScene(), {
    add: {
      image: (x: number, y: number, _t: string, f: string) => make(x, y, f),
      sprite: (x: number, y: number) => make(x, y, 'cat'),
      rectangle: (x: number, y: number) => make(x, y),
      tileSprite: (x: number, y: number, _w: number, _h: number, _t: string, f: string) =>
        make(x, y, f),
      renderTexture: (x: number, y: number) => make(x, y),
      particles: (x: number, y: number) => make(x, y, 'emitter'),
    },
    cameras: { main },
    registry: {
      get: (k: string) => registry.get(k),
      set: (k: string, v: unknown) => registry.set(k, v),
    },
    events: { on: vi.fn(), off: vi.fn(), once: vi.fn() },
    game: { renderer: { type: 2 } },
    scene: { launch: vi.fn() },
    textures: { exists: () => true, get: () => ({ frameTotal: 9, has: () => true }) },
    load: { isLoading: () => false },
    time: { now: 0 },
  }) as unknown as WorldScene;
  scene.create();
  return {
    scene,
    bridge,
    live: () => all.filter((o) => !o.destroyed),
    bursts: (depth) =>
      all.filter((o) => o.frame === 'emitter' && o.depth === depth).flatMap((o) => o.bursts),
    view: () => ({
      x: camera.scrollX,
      y: camera.scrollY,
      w: camera.width / camera.zoom,
      h: camera.height / camera.zoom,
    }),
    step: (ticks = 1) => {
      // jsdom reports a hidden page, so the scene itself never advances the sim.
      for (let i = 0; i < ticks; i++) {
        bridge.advance(100);
        scene.update(0, 100);
      }
    },
  };
}
const save = (room: Room, tier: ShopTierId, drop?: string): SaveV2File => {
  const state = createSimState(7, tier);
  const items = state.items.filter((i) => i.kind !== drop);
  return { ...room.bridge.getState().save, state: { ...state, items } };
};
/** Cook the focused order perfectly and return the cat that got it. */
function serve(room: Room): number {
  for (let i = 0; i < 200; i++) {
    const day = room.bridge.getState().day!;
    const cat = day.cats.find((c) => c.id === day.counter.focusCatId);
    if (!cat) {
      room.step();
      continue;
    }
    room.bridge.enqueue({ t: 'ladle', broth: cat.recipeId, hold: 750 });
    room.bridge.enqueue({ t: 'noodles', stop: 700 });
    for (const id of cat.requiredToppings) room.bridge.enqueue({ t: 'topping', id });
    room.step();
    return cat.id;
  }
  throw new Error('no cat came to order');
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

describe('rebuilding the room', () => {
  it('keeps time of day, effects and shadows when only the furniture changes', () => {
    const room = open('stall');
    room.bridge.startDay(DEFAULT_CHOICE);
    room.step(30);
    expect(lights().shadows()).toBeGreaterThan(0);
    lights().setTimeOfDay('dusk');
    const before = { hook: lights(), glows: lights().glows(), shadows: lights().shadows() };
    const emitters = room.live().filter((o) => o.frame === 'emitter');
    const props = room.live().filter((o) => o.frame?.startsWith('prop/')).length;
    // Same shop, lantern sold: what a build-mode edit does to the saved layout.
    const state = room.bridge.getState();
    const items = state.save.state.items.filter((i) => i.kind !== 'lantern');
    (state as { save: SaveV2File }).save = {
      ...state.save,
      state: { ...state.save.state, items },
    };
    (room.scene as unknown as { onBridgeNotice: (n: object) => void }).onBridgeNotice({
      kind: 'shop',
      tierId: 'stall',
      tierUpgraded: false,
    });
    expect(room.live().filter((o) => o.frame?.startsWith('prop/'))).toHaveLength(props - 1);
    expect(lights()).toBe(before.hook);
    expect(lights().phase()).toBe('dusk');
    expect(lights().glows()).toBe(before.glows - 1);
    expect(lights().shadows()).toBe(before.shadows);
    expect(emitters.every((o) => !o.destroyed)).toBe(true);
    room.step(5); // shadows still move with their cats
    expect(lights().shadows()).toBeGreaterThan(0);
  });

  it('gives another shop fresh lighting at the same time of day, with no old shadows', () => {
    const room = open('cart');
    room.bridge.startDay(DEFAULT_CHOICE);
    room.step(30);
    lights().setTimeOfDay('dusk');
    const old = lights();
    expect(old.shadows()).toBeGreaterThan(0);
    room.bridge.replaceSave(save(room, 'grand-hall'));
    expect(lights()).not.toBe(old);
    expect(lights().phase()).toBe('dusk');
    expect(room.live().filter((o) => o.frame === 'fx/shadow_cat')).toEqual([]);
    expect(room.live().filter((o) => o.depth === DEPTH_GLOW)).toHaveLength(lights().glows());
    // Back to the Cart and into service: a stale shadow handle would throw here.
    room.bridge.replaceSave(save(room, 'cart'));
    room.bridge.startDay(DEFAULT_CHOICE);
    room.step(30);
    expect(lights().shadows()).toBeGreaterThan(0);
    expect(room.live().filter((o) => o.frame === 'fx/shadow_cat')).toHaveLength(lights().shadows());
  });
});

describe('effects', () => {
  it.each(['cart', 'stall', 'small-shop', 'ramen-bar', 'grand-hall'] as const)(
    '%s: coins, hearts and steam come from the cat served and the real stoves',
    (tier) => {
      const room = open(tier);
      room.bridge.startDay(DEFAULT_CHOICE);
      for (let served = 0; served < 3; served++) {
        const coinsBefore = room.bursts(DEPTH_BURST).length;
        const id = serve(room);
        const cat = room.bridge.getState().day!.cats.find((c) => c.id === id)!;
        expect(cat.served).toBe(true);
        const feet = room.scene.getRoomAnchors().seatFeet(cat.seat!);
        const fresh = room.bursts(DEPTH_BURST).slice(coinsBefore);
        expect(fresh.length).toBeGreaterThan(0);
        const own = room.bursts(DEPTH_BURST).filter((b) => b.x === feet.x && b.y < feet.y);
        expect(own.length, `${tier} seat ${cat.seat}`).toBeGreaterThanOrEqual(2);
      }
      const stoves = (
        room.scene.getRoomAnchors() as unknown as { lights(): { kind: string; x: number }[] }
      )
        .lights()
        .filter((l) => l.kind === 'stove')
        .map((l) => l.x);
      const steam = room.bursts(DEPTH_STEAM).map((b) => b.x);
      expect(new Set(steam)).toEqual(new Set(stoves));
    },
  );
});

describe('moving up to a bigger shop', () => {
  it('bursts coins and hearts along the new eaves once, when the sheet is closed', () => {
    const room = open('cart');
    room.bridge.setPaused(true);
    room.bridge.replaceSave(save(room, 'stall'));
    room.scene.update(0, 16);
    expect(room.bursts(DEPTH_BURST)).toEqual([]);
    room.bridge.setPaused(false);
    room.scene.update(0, 16);
    const { w } = ROOM_SIZES.stall;
    const xs = room.bursts(DEPTH_BURST).map((b) => b.x);
    expect(new Set(xs)).toEqual(new Set([48, w / 2, w - 48]));
    const count = xs.length;
    room.scene.update(0, 16);
    expect(room.bursts(DEPTH_BURST)).toHaveLength(count);
  });

  it('is one quiet pulse with reduced motion, and nothing for a smaller or equal shop', () => {
    const calm = open('cart', [1920, 1080, 1], true);
    calm.bridge.replaceSave(save(calm, 'stall'));
    calm.scene.update(0, 16);
    expect(new Set(calm.bursts(DEPTH_BURST).map((b) => b.x))).toEqual(new Set([144]));

    const down = open('grand-hall');
    down.bridge.replaceSave(save(down, 'stall'));
    down.bridge.replaceSave(save(down, 'stall', 'lantern'));
    down.scene.update(0, 16);
    expect(down.bursts(DEPTH_BURST)).toEqual([]);
  });
});

describe('camera in a room bigger than the screen', () => {
  const PHONE = [320, 480, 3] as const;
  const inside = (
    view: ReturnType<Room['view']>,
    p: { x: number; y: number },
    margin = 16,
  ): boolean =>
    p.x >= view.x + margin &&
    p.x <= view.x + view.w - margin &&
    p.y >= view.y + margin &&
    p.y <= view.y + view.h - margin;

  it('rests on the stoves while no order is in focus', () => {
    for (const tier of ['ramen-bar', 'grand-hall'] as const) {
      const room = open(tier, PHONE);
      room.bridge.startDay(DEFAULT_CHOICE);
      room.step(2);
      expect(room.bridge.getState().day!.counter.focusCatId).toBeNull();
      const stoves = room.bridge
        .getState()
        .save.state.items.filter((i) => i.kind === 'stove')
        .map((i) => ({ x: 32 + i.x * 32 + 16, y: 32 + i.y * 32 + 16 }));
      for (const s of stoves) expect(inside(room.view(), s), `${tier} ${s.x},${s.y}`).toBe(true);
    }
  });

  it('glides to the cat being served, wherever it sits, and stays inside the room', () => {
    const room = open('grand-hall', PHONE);
    room.bridge.startDay(DEFAULT_CHOICE);
    const seen = new Set<number>();
    for (let i = 0; i < 6; i++) {
      const id = serve(room);
      seen.add(room.bridge.getState().day!.cats.find((c) => c.id === id)!.seat!);
      const focused = (): number | null => room.bridge.getState().day!.counter.focusCatId;
      for (let t = 0; t < 200 && focused() === null; t++) room.step();
      const next = focused();
      expect(next).not.toBeNull();
      room.step(25); // two and a half seconds is plenty for the glide
      expect(focused()).toBe(next);
      const seat = room.bridge.getState().day!.cats.find((c) => c.id === next)!.seat!;
      const feet = room.scene.getRoomAnchors().seatFeet(seat);
      expect(inside(room.view(), { x: feet.x, y: feet.y - 22 }), `seat ${seat}`).toBe(true);
      const view = room.view();
      expect(view.x).toBeGreaterThanOrEqual(0);
      expect(view.y).toBeGreaterThanOrEqual(0);
      expect(view.x + view.w).toBeLessThanOrEqual(ROOM_SIZES['grand-hall'].w + 0.5);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('holds still behind the settings sheet and lets go when the day is over', () => {
    const room = open('grand-hall', PHONE);
    const title = room.view();
    room.bridge.startDay(DEFAULT_CHOICE);
    room.step(40);
    const during = room.view();
    expect(during).not.toEqual(title);
    room.bridge.setPaused(true);
    for (let i = 0; i < 200; i++) room.scene.update(0, 16);
    const held = room.view();
    room.scene.update(0, 16);
    expect(room.view()).toEqual(held);
    room.bridge.replaceSave(save(room, 'grand-hall'));
    room.scene.update(0, 16);
    expect(room.view()).toEqual(title);
  });
});

describe('framing a fitted room on a wide desktop stage', () => {
  it('anchors the Cart to the bottom, where its alley backdrop fills the space above', () => {
    const room = open('cart', [1920, 1080, 1]);
    const vp = computeViewport(1920, 1080, 1, NO_INSETS);
    const cam = (
      room.scene as unknown as { registry: { get: (k: string) => unknown } }
    ).registry.get('v2WorldCamera') as { zoom: number; scrollY: number };
    // The cart's bottom edge sits on the bottom of the stage.
    const bottom = vp.stage.y - cam.scrollY * cam.zoom + ROOM_SIZES.cart.h * cam.zoom;
    expect(bottom).toBe(vp.stage.y + vp.stage.h);
    expect(room.view().h).toBeCloseTo(vp.stage.h / cam.zoom, 6);
  });

  it('leaves upgraded rooms centred: they have no camera-following backdrop', () => {
    for (const tier of ['stall', 'small-shop', 'ramen-bar', 'grand-hall'] as const) {
      const room = open(tier, [1366, 768, 1]);
      const vp = computeViewport(1366, 768, 1, NO_INSETS);
      const cam = (
        room.scene as unknown as { registry: { get: (k: string) => unknown } }
      ).registry.get('v2WorldCamera') as { zoom: number; scrollY: number };
      const spare = vp.stage.h - ROOM_SIZES[tier].h * cam.zoom;
      if (spare < 64) continue; // too little spare height to have anchored anyway
      const bottom = vp.stage.y - cam.scrollY * cam.zoom + ROOM_SIZES[tier].h * cam.zoom;
      expect(bottom, `${tier} centred`).toBeLessThan(vp.stage.y + vp.stage.h);
    }
  });
});
