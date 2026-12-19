/**
 * G1.5 placeholder nine-slice skins. These are clean paletteV2 canvas
 * textures; NN-A1.4 replaces them with painted art. No runtime Phaser import:
 * the pure descriptors can be checked by unit tests.
 */
import type Phaser from 'phaser';
import { hexToNumber } from '../../../theme/palette';
import { PALETTE_V2, type PaletteV2Token } from '../../../theme/paletteV2';

export type SliceSkin = {
  readonly key: string;
  readonly w: number;
  readonly h: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly fill: PaletteV2Token;
  readonly edge: PaletteV2Token;
};

export const SLICE_SKINS = {
  btn_hero: {
    key: 'ui/btn_hero',
    w: 24,
    h: 24,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'brothGold',
    edge: 'woodDark',
  },
  btn_cream: {
    key: 'ui/btn_cream',
    w: 24,
    h: 24,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'cream',
    edge: 'woodDark',
  },
  pill_hud: {
    key: 'ui/pill_hud',
    w: 24,
    h: 16,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'parchment',
    edge: 'woodUmber',
  },
  card_parchment: {
    key: 'ui/card_parchment',
    w: 32,
    h: 32,
    left: 10,
    right: 10,
    top: 10,
    bottom: 10,
    fill: 'parchment',
    edge: 'woodDark',
  },
  toast_lantern: {
    key: 'ui/toast_lantern',
    w: 24,
    h: 24,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'lanternYellow',
    edge: 'shoyuDark',
  },
  bubble_cream: {
    key: 'ui/bubble_cream',
    w: 24,
    h: 24,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'cream',
    edge: 'ink',
  },
  sheet_oak: {
    key: 'ui/sheet_oak',
    w: 32,
    h: 32,
    left: 10,
    right: 10,
    top: 10,
    bottom: 10,
    fill: 'cream',
    edge: 'woodDark',
  },
  tray_wood: {
    key: 'ui/tray_wood',
    w: 24,
    h: 24,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'woodUmber',
    edge: 'woodDark',
  },
  modal_frame: {
    key: 'ui/modal_frame',
    w: 32,
    h: 32,
    left: 10,
    right: 10,
    top: 10,
    bottom: 10,
    fill: 'parchment',
    edge: 'woodDark',
  },
  tab_bookmark: {
    key: 'ui/tab_bookmark',
    w: 24,
    h: 24,
    left: 8,
    right: 8,
    top: 8,
    bottom: 8,
    fill: 'brothGold',
    edge: 'woodDark',
  },
} as const satisfies Record<string, SliceSkin>;

export type SliceSkinId = keyof typeof SLICE_SKINS;

/** Paint one flat, crisp 9-slice placeholder into a Phaser canvas texture. */
export function paintSliceTexture(scene: Phaser.Scene, skin: SliceSkin): void {
  if (scene.textures.exists(skin.key)) return;
  const tex = scene.textures.createCanvas(skin.key, skin.w, skin.h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.fillStyle = PALETTE_V2[skin.fill];
  ctx.fillRect(0, 0, skin.w, skin.h);
  ctx.fillStyle = PALETTE_V2[skin.edge];
  // A 1 px border keeps the stretched centre visibly bounded without art.
  ctx.fillRect(0, 0, skin.w, 1);
  ctx.fillRect(0, skin.h - 1, skin.w, 1);
  ctx.fillRect(0, 0, 1, skin.h);
  ctx.fillRect(skin.w - 1, 0, 1, skin.h);
  tex.refresh();
}

/** Queue every placeholder skin. Safe to call from any G1.5 scene's preload. */
export function preloadSliceTextures(scene: Phaser.Scene): void {
  for (const skin of Object.values(SLICE_SKINS)) paintSliceTexture(scene, skin);
}

/** Numeric tint for a palette token, for shapes and fallback rendering. */
export const sliceColor = (token: PaletteV2Token): number => hexToNumber(PALETTE_V2[token]);

/** Build a NineSlice; the pure spec is shared with the unit tests. */
export function makeSlice(
  scene: Phaser.Scene,
  skin: SliceSkin,
  w: number,
  h: number,
): Phaser.GameObjects.NineSlice {
  // Optional chaining keeps scene mocks without a texture manager working.
  const atlasBacked =
    scene.textures?.exists('ui-food-0') && scene.textures.get('ui-food-0').has(skin.key);
  const slice = scene.add.nineslice(
    0,
    0,
    atlasBacked ? 'ui-food-0' : skin.key,
    atlasBacked ? skin.key : undefined,
    w,
    h,
    skin.left,
    skin.right,
    skin.top,
    skin.bottom,
  );
  slice.setOrigin(0, 0);
  return slice;
}
