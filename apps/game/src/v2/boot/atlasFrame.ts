/**
 * Atlas bridge for the v2 rig (NN-G3.1). Owns atlas preloading, load-state
 * gating and the two-level missing-frame fallback shared by all stage renderers.
 */
import Phaser from 'phaser';
import { PALETTE_V2, type PaletteV2Token } from '../../theme/paletteV2';
import catsPngUrl from '../assets/atlases/cats-0.png?url&no-inline';
import catsJsonUrl from '../assets/atlases/cats-0.json?url&no-inline';
import worldPngUrl from '../assets/atlases/world-0.png?url&no-inline';
import worldJsonUrl from '../assets/atlases/world-0.json?url&no-inline';
import uiFoodPngUrl from '../assets/atlases/ui-food-0.png?url&no-inline';
import uiFoodJsonUrl from '../assets/atlases/ui-food-0.json?url&no-inline';

export const V2_ATLAS_KEYS = ['cats-0', 'world-0', 'ui-food-0'] as const;

export type RigLoadState = {
  readonly cats: 'atlas' | 'fallback';
  readonly world: 'atlas' | 'fallback';
  readonly food: 'atlas' | 'fallback';
  readonly finished: boolean;
};

/** A page is a real atlas only once its texture has more than one frame. */
function hasAtlasPage(scene: Phaser.Scene, page: string): boolean {
  return scene.textures.exists(page) && scene.textures.get(page).frameTotal > 1;
}

/** Current rig readiness; safe to poll from create/update. */
export function rigLoadState(scene: Phaser.Scene): RigLoadState {
  const loading = scene.load.isLoading();
  const state = {
    cats: hasAtlasPage(scene, 'cats-0') ? ('atlas' as const) : ('fallback' as const),
    world: hasAtlasPage(scene, 'world-0') ? ('atlas' as const) : ('fallback' as const),
    food: hasAtlasPage(scene, 'ui-food-0') ? ('atlas' as const) : ('fallback' as const),
    finished: !loading,
  };
  if (loading)
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
      state.finished = true;
      state.cats = hasAtlasPage(scene, 'cats-0') ? 'atlas' : 'fallback';
      state.world = hasAtlasPage(scene, 'world-0') ? 'atlas' : 'fallback';
      state.food = hasAtlasPage(scene, 'ui-food-0') ? 'atlas' : 'fallback';
    });
  return state;
}

/**
 * Queue every v2 atlas page exactly once. `preloadV2Assets` already queues
 * 'ui-food-0', which Phaser reports through its Set-typed list/inflight, so
 * that page is skipped without a duplicate loader entry.
 */
export function preloadV2Atlases(scene: Phaser.Scene): void {
  const urls: Record<(typeof V2_ATLAS_KEYS)[number], readonly [string, string]> = {
    'cats-0': [catsPngUrl, catsJsonUrl],
    'world-0': [worldPngUrl, worldJsonUrl],
    'ui-food-0': [uiFoodPngUrl, uiFoodJsonUrl],
  };
  const queued = new Set<string>([
    ...[...scene.load.list].map((file) => file.key),
    ...[...scene.load.inflight].map((file) => file.key),
  ]);
  for (const key of V2_ATLAS_KEYS) {
    if (scene.textures.exists(key) || queued.has(key)) continue;
    const [png, json] = urls[key];
    scene.load.atlas(key, png, json);
    queued.add(key);
  }
}

/** First page that owns the logical frame, or null if the rig lacks it. */
export function resolveAtlasFrame(
  scene: Phaser.Scene,
  logicalKey: string,
): { readonly texture: string; readonly frame: string } | null {
  for (const page of V2_ATLAS_KEYS)
    if (hasAtlasPage(scene, page) && scene.textures.get(page).has(logicalKey))
      return { texture: page, frame: logicalKey };
  return null;
}

type FallbackSpec = {
  readonly match: (key: string) => boolean;
  readonly width: number;
  readonly height: number;
  readonly fill: PaletteV2Token;
  readonly originX: number;
  readonly originY: number;
};

const starts =
  (prefix: string) =>
  (key: string): boolean =>
    key.startsWith(prefix);

/** Prefix-ordered; first matching row wins. Mirrors scripts/art-v2/manifest.mjs. */
export const FALLBACK_SPECS: readonly FallbackSpec[] = [
  {
    match: starts('cat/'),
    width: 32,
    height: 48,
    fill: 'tabbyOrange',
    originX: 0.5,
    originY: 44 / 48,
  },
  { match: starts('tile/'), width: 32, height: 32, fill: 'woodMid', originX: 0, originY: 0 },
  {
    match: starts('backdrop/'),
    width: 256,
    height: 128,
    fill: 'nightBlue',
    originX: 0,
    originY: 0,
  },
  {
    match: (key) =>
      ['prop/lantern_bracket', 'prop/noren', 'prop/sign', 'prop/chalkboard_easel'].includes(key),
    width: 32,
    height: 48,
    fill: 'lanternYellow',
    originX: 0.5,
    originY: 1,
  },
  {
    match: starts('prop/stove'),
    width: 32,
    height: 48,
    fill: 'woodUmber',
    originX: 0.5,
    originY: 1,
  },
  { match: starts('prop/'), width: 32, height: 32, fill: 'woodUmber', originX: 0.5, originY: 1 },
  {
    match: starts('fx/shadow_small'),
    width: 24,
    height: 8,
    fill: 'ink',
    originX: 0.5,
    originY: 0.5,
  },
  {
    match: starts('fx/shadow_cat'),
    width: 28,
    height: 10,
    fill: 'ink',
    originX: 0.5,
    originY: 0.5,
  },
  {
    match: starts('fx/rain_drop'),
    width: 8,
    height: 16,
    fill: 'seafoamGlaze',
    originX: 0.5,
    originY: 0.5,
  },
  { match: starts('fx/petal_0'), width: 8, height: 8, fill: 'sakura', originX: 0.5, originY: 0.5 },
  {
    match: (key) =>
      starts('food/vessel_')(key) || (starts('food/')(key) && key.endsWith('_counter')),
    width: 64,
    height: 64,
    fill: 'brothGold',
    originX: 0.5,
    originY: 0.5,
  },
  {
    match: starts('food/top_'),
    width: 48,
    height: 48,
    fill: 'brothGold',
    originX: 0.5,
    originY: 0.5,
  },
  {
    match: (key) => starts('food/')(key) && key.endsWith('_table'),
    width: 24,
    height: 20,
    fill: 'cream',
    originX: 0.5,
    originY: 0.5,
  },
  {
    match: starts('icon/ing_'),
    width: 32,
    height: 32,
    fill: 'parchment',
    originX: 0.5,
    originY: 0.5,
  },
  { match: starts('icon/'), width: 24, height: 24, fill: 'parchment', originX: 0.5, originY: 0.5 },
  {
    match: starts('ui/stamp_'),
    width: 72,
    height: 36,
    fill: 'crimsonDeep',
    originX: 0.5,
    originY: 0.5,
  },
  {
    match: starts('ui/crest_title'),
    width: 256,
    height: 84,
    fill: 'brothGold',
    originX: 0.5,
    originY: 0.5,
  },
  { match: starts('ui/'), width: 32, height: 32, fill: 'parchment', originX: 0, originY: 0 },
  { match: () => true, width: 32, height: 32, fill: 'parchment', originX: 0, originY: 0 },
];

/** Draw a solid placeholder for a missing logical frame, never drop the actor. */
export function drawFallbackPrimitive(
  scene: Phaser.Scene,
  x: number,
  y: number,
  logicalKey: string,
): Phaser.GameObjects.Rectangle {
  const spec =
    FALLBACK_SPECS.find((row) => row.match(logicalKey)) ??
    FALLBACK_SPECS[FALLBACK_SPECS.length - 1]!;
  return scene.add
    .rectangle(x, y, spec.width, spec.height, Number.parseInt(PALETTE_V2[spec.fill].slice(1), 16))
    .setOrigin(spec.originX, spec.originY);
}
