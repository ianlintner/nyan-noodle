import { describe, expect, it, vi } from 'vitest';
import { PALETTE_V2, type PaletteV2Token } from '../../theme/paletteV2';
// The manifest is a plain .mjs module with no .d.ts; its shape is pinned to the rows below.
// @ts-expect-error -- untyped JS module
import { FRAMES } from '../../../../../scripts/art-v2/manifest.mjs';
import {
  V2_ATLAS_KEYS,
  drawFallbackPrimitive,
  preloadV2Atlases,
  resolveAtlasFrame,
  rigLoadState,
} from './atlasFrame';

vi.mock('phaser', () => ({
  default: { Loader: { Events: { COMPLETE: 'complete' } } },
}));

const COMPLETE = 'complete';

type FakeTexture = { frameTotal: number; frames: Set<string>; has: (key: string) => boolean };
type FakeFile = { key: string };
type FakeScene = {
  textures: {
    map: Map<string, FakeTexture>;
    exists: (key: string) => boolean;
    get: (key: string) => FakeTexture;
  };
  load: {
    list: Set<FakeFile>;
    inflight: Set<FakeFile>;
    callbacks: Map<string, (() => void)[]>;
    isLoading: () => boolean;
    once: (event: string, cb: () => void) => void;
    atlas: (key: string, png: string, json: string) => void;
  };
  add: { rectangle: ReturnType<typeof vi.fn> };
};

function scene(loading = false): FakeScene {
  const map = new Map<string, FakeTexture>();
  const list = new Set<FakeFile>();
  const inflight = new Set<FakeFile>();
  const callbacks = new Map<string, (() => void)[]>();
  return {
    textures: {
      map,
      exists: (key) => map.has(key),
      get: (key) =>
        map.get(key) ?? {
          frameTotal: 0,
          frames: new Set(),
          has: () => false,
        },
    },
    load: {
      list,
      inflight,
      callbacks,
      isLoading: () => loading,
      once: (event, cb) => callbacks.set(event, [...(callbacks.get(event) ?? []), cb]),
      atlas: (key, png, json) => {
        expect(png).toBeTruthy();
        expect(json).toBeTruthy();
        list.add({ key });
      },
    },
    add: { rectangle: vi.fn(() => ({ setOrigin: vi.fn(() => ({ id: 'rect' })) })) },
  };
}

function addPage(s: FakeScene, key: string, frames: string[]): void {
  s.textures.map.set(key, {
    frameTotal: frames.length + 1,
    frames: new Set(frames),
    has: (frame) => frames.includes(frame),
  });
}

const pageForCategory = (category: string): string => {
  if (['cat', 'catOverlay', 'catAccessory'].includes(category)) return 'cats-0';
  if (['tile', 'prop', 'fx', 'backdrop'].includes(category)) return 'world-0';
  return 'ui-food-0';
};

const loaded = (): FakeScene => {
  const s = scene();
  for (const page of V2_ATLAS_KEYS)
    addPage(
      s,
      page,
      FRAMES.filter((f: { category: string }) => pageForCategory(f.category) === page).map(
        (f: { key: string }) => f.key,
      ),
    );
  return s;
};

describe('preloadV2Atlases', () => {
  it('queues all three pages once on a fresh scene', () => {
    const s = scene();
    preloadV2Atlases(s as never);
    expect([...s.load.list].map((f) => f.key)).toEqual([...V2_ATLAS_KEYS]);
  });

  it('skips an already-queued ui-food-0 (preloadV2Assets seam)', () => {
    const s = scene();
    s.load.list.add({ key: 'ui-food-0' });
    preloadV2Atlases(s as never);
    expect([...s.load.list].map((f) => f.key)).toEqual(['ui-food-0', 'cats-0', 'world-0']);
  });

  it('skips in-flight and already-loaded pages', () => {
    const s = scene(true);
    s.load.inflight.add({ key: 'cats-0' });
    addPage(s, 'world-0', ['tile/cart_floor_0']);
    preloadV2Atlases(s as never);
    expect([...s.load.list].map((f) => f.key)).toEqual(['ui-food-0']);
  });
});

describe('rigLoadState', () => {
  it('reports fallback and finished=false while the loader is in flight', () => {
    const s = scene(true);
    const state = rigLoadState(s as never);
    expect(state).toEqual({
      cats: 'fallback',
      world: 'fallback',
      food: 'fallback',
      finished: false,
    });
  });

  it('marks atlas pages and completion from the COMPLETE event', () => {
    const s = scene(true);
    const state = rigLoadState(s as never);
    addPage(s, 'cats-0', ['cat/tabby/idle_0']);
    s.load.callbacks.get(COMPLETE)?.forEach((cb) => cb());
    expect(state.finished).toBe(true);
    expect(state.cats).toBe('atlas');
    expect(state.world).toBe('fallback');
  });

  it('treats a single-frame texture as fallback and an idle loader as finished', () => {
    const s = scene();
    addPage(s, 'world-0', []);
    s.textures.map.set('world-0', {
      frameTotal: 1,
      frames: new Set(),
      has: () => false,
    });
    expect(rigLoadState(s as never)).toEqual({
      cats: 'fallback',
      world: 'fallback',
      food: 'fallback',
      finished: true,
    });
  });
});

describe('resolveAtlasFrame', () => {
  it('resolves every manifest key on mocked loaded atlases', () => {
    const s = loaded();
    // NN-A2.3: 308 merged base + 445 new cat/expression/accessory frames.
    // NN-A2.4 appends 90 frames (44 portraits + 12 keepsakes + 15 food + 19 UI)
    // to the merged 753 base. NN-A2.5 appends 12 weather FX frames to the merged 843 base (855 total, not card 854: NN-FIX added one extra frozen icon on origin/main).
    expect(FRAMES).toHaveLength(855);
    for (const frame of FRAMES as readonly { category: string; key: string }[]) {
      expect(resolveAtlasFrame(s as never, frame.key), frame.key).toEqual({
        texture: pageForCategory(frame.category),
        frame: frame.key,
      });
    }
  });

  it('returns null on missing pages and on frames omitted by a loaded page', () => {
    const s = scene();
    expect(resolveAtlasFrame(s as never, 'cat/tabby/idle_0')).toBeNull();
    addPage(s, 'cats-0', ['cat/tabby/idle_0']);
    expect(resolveAtlasFrame(s as never, 'fx/shadow_cat')).toBeNull();
  });
});

describe('FALLBACK_SPECS / drawFallbackPrimitive', () => {
  it('matches manifest keys in prefix order with exact size, fill and origin', () => {
    const expected = [
      ['cat/tabby/idle_0', 32, 48, 'tabbyOrange', 0.5, 44 / 48],
      ['tile/cart_floor_0', 32, 32, 'woodMid', 0, 0],
      ['backdrop/alley_0', 256, 128, 'nightBlue', 0, 0],
      ['prop/lantern_bracket', 32, 48, 'lanternYellow', 0.5, 1],
      ['prop/noren', 32, 48, 'lanternYellow', 0.5, 1],
      ['prop/sign', 32, 48, 'lanternYellow', 0.5, 1],
      ['prop/chalkboard_easel', 32, 48, 'lanternYellow', 0.5, 1],
      ['prop/stove', 32, 48, 'woodUmber', 0.5, 1],
      ['prop/counter', 32, 32, 'woodUmber', 0.5, 1],
      ['fx/shadow_small', 24, 8, 'ink', 0.5, 0.5],
      ['fx/shadow_cat', 28, 10, 'ink', 0.5, 0.5],
      ['fx/rain_drop', 8, 16, 'seafoamGlaze', 0.5, 0.5],
      ['fx/petal_0', 8, 8, 'sakura', 0.5, 0.5],
      ['food/vessel_pot_0', 64, 64, 'brothGold', 0.5, 0.5],
      ['food/bowl_shoyu_counter', 64, 64, 'brothGold', 0.5, 0.5],
      ['food/top_egg', 48, 48, 'brothGold', 0.5, 0.5],
      ['food/bowl_egg_table', 24, 20, 'cream', 0.5, 0.5],
      ['icon/ing_egg', 32, 32, 'parchment', 0.5, 0.5],
      ['icon/coin', 24, 24, 'parchment', 0.5, 0.5],
      ['ui/stamp_purrfect', 72, 36, 'crimsonDeep', 0.5, 0.5],
      ['ui/crest_title', 256, 84, 'brothGold', 0.5, 0.5],
      ['ui/btn_hero', 32, 32, 'parchment', 0, 0],
      ['unknown/key', 32, 32, 'parchment', 0, 0],
    ] as const;
    for (const [key, w, h, fill, ox, oy] of expected) {
      const s = scene();
      drawFallbackPrimitive(s as never, 7, 11, key);
      expect(s.add.rectangle, key).toHaveBeenCalledWith(
        7,
        11,
        w,
        h,
        Number.parseInt(PALETTE_V2[fill as PaletteV2Token].slice(1), 16),
      );
      expect(vi.mocked(s.add.rectangle).mock.results.at(-1)?.value.setOrigin).toHaveBeenCalledWith(
        ox,
        oy,
      );
    }
  });

  it('covers every manifest frame with a fallback spec', () => {
    for (const frame of FRAMES as readonly { category: string; key: string }[]) {
      const s = scene();
      drawFallbackPrimitive(s as never, 0, 0, frame.key);
      expect(s.add.rectangle).toHaveBeenCalledTimes(1);
    }
  });
});
