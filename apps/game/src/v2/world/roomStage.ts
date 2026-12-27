/** Shared room renderer for every v2 shop footprint. Cart delegates to the
 * frozen cartStage so existing pixel probes stay exact; tiers 2-5 are drawn from
 * their own A2 tiles, with tinted A1 tiles as the fallback. */
import type Phaser from 'phaser';
import {
  defaultItems,
  entryCell,
  getTier,
  type BuildItem,
  type FurnitureKind,
  type ShopTierId,
} from '@nyan-noodle/sim';
import { resolveAtlasFrame } from '../boot/atlasFrame';
import { PALETTE_V2, type PaletteV2Token } from '../../theme/paletteV2';
import { createCartStage, floorVariant } from './cartStage';
import { DEPTH, yDepth } from './depth';
import type { LightSource } from './lighting';
import { TILE, cellFeet, roomAnchorsFor, roomLightsFor, type RoomAnchors } from './roomAnchors';

export interface RoomStageHandle extends RoomAnchors {
  updateLayout(cam: Phaser.Cameras.Scene2D.Camera): void;
  lights(): readonly LightSource[];
  destroy(): void;
}
type IndoorTier = Exclude<ShopTierId, 'cart'>;
const LOOK: Readonly<Record<IndoorTier, { prefix: string; tint: PaletteV2Token }>> = {
  stall: { prefix: 'stall', tint: 'bambooMid' },
  'small-shop': { prefix: 'small_shop', tint: 'tealTile' },
  'ramen-bar': { prefix: 'ramen_bar', tint: 'plumRose' },
  'grand-hall': { prefix: 'grand_hall', tint: 'crimsonDeep' },
};
/**
 * Atlas frame for each sim furniture kind, then the older piece that stands in
 * while its own art is missing. Keyed by the sim's kinds, so a new kind without
 * a frame does not compile.
 */
export const PROP_FRAMES: Readonly<Record<FurnitureKind, readonly [string, string?]>> = {
  stool: ['prop/stool'],
  table: ['prop/table'],
  counter: ['prop/counter'],
  stove: ['prop/stove'],
  lantern: ['prop/lantern_bracket'],
  plant: ['prop/plant'],
  'bar-counter': ['prop/bar_counter', 'prop/counter'],
  booth: ['prop/booth', 'prop/table'],
  'big-pot': ['prop/big_pot', 'prop/stove'],
  'menu-board': ['prop/menu_board', 'prop/wall_menu'],
  'koi-tank': ['prop/koi_tank_0', 'prop/plant'],
  'maneki-neko': ['prop/maneki_neko_0', 'prop/plant'],
};
const col = (key: PaletteV2Token): number =>
  Number.parseInt((PALETTE_V2[key] as string).slice(1), 16);

/** Cart stage: same pixels as cartStage.ts, exact frozen anchors and lights. */
function createCartRoomStage(scene: Phaser.Scene): RoomStageHandle {
  const stage = createCartStage(scene);
  return {
    ...roomAnchorsFor('cart', []),
    updateLayout: (cam) => stage.updateLayout(cam), // the alley follows the camera
    lights: () => roomLightsFor('cart', []),
    destroy: () => stage.destroy(),
  };
}

function drawTierRoom(
  scene: Phaser.Scene,
  tierId: IndoorTier,
  items: readonly BuildItem[],
): Phaser.GameObjects.GameObject[] {
  const { gridWidth: gw, gridHeight: gh } = getTier(tierId);
  const { prefix, tint } = LOOK[tierId];
  const objects: Phaser.GameObjects.GameObject[] = [];
  /** One 32x32 tile at a room column/row; tinted when it is only a stand-in. */
  const tile = (tx: number, ty: number, key: string, fallback: string, depth: number): void => {
    const own = resolveAtlasFrame(scene, key);
    const frame = own ?? resolveAtlasFrame(scene, fallback);
    const [x, y] = [tx * TILE, ty * TILE];
    if (!frame) {
      const flat = scene.add.rectangle(x, y, TILE, TILE, col(tint), 0.38);
      objects.push(flat.setOrigin(0).setDepth(depth));
      return;
    }
    const image = scene.add.image(x, y, frame.texture, frame.frame).setOrigin(0).setDepth(depth);
    if (!own) image.setTint(col(tint));
    objects.push(image);
  };
  const door = entryCell(tierId);
  const front = gh + 1;
  for (let tx = 0; tx < gw + 2; tx++) {
    const odd = tx & 1;
    tile(tx, 0, `tile/${prefix}_eave_${odd}`, `tile/cart_awning_${odd}`, DEPTH.WALL);
    for (let ty = 1; ty <= gh; ty++) {
      const v = floorVariant(tx, ty);
      tile(tx, ty, `tile/${prefix}_floor_${v}`, `tile/cart_floor_${v}`, DEPTH.FLOOR);
    }
    // The front wall, open where the cats come in.
    if (tx === door.x + 1)
      tile(tx, front, `tile/${prefix}_threshold_0`, 'tile/cart_curb_0', DEPTH.WALL);
    else tile(tx, front, `tile/${prefix}_wall_${odd}`, `tile/cart_wall_${odd}`, DEPTH.WALL);
  }
  for (let ty = 1; ty <= gh; ty++)
    for (const tx of [0, gw + 1])
      tile(tx, ty, `tile/${prefix}_wall_${ty & 1}`, `tile/cart_wall_${ty & 1}`, DEPTH.WALL);
  // Every shop stands on the same paved alley as the Cart.
  const street = resolveAtlasFrame(scene, 'backdrop/alley_3');
  const [y, w, h] = [(front + 1) * TILE, (gw + 2) * TILE, 2 * TILE];
  const pavement = street
    ? scene.add.tileSprite(0, y, w, h, street.texture, street.frame)
    : scene.add.rectangle(0, y, w, h, col('shadowSlate'));
  objects.push(pavement.setOrigin(0).setDepth(DEPTH.FLOOR));

  for (const item of items) {
    const [key, standIn] = PROP_FRAMES[item.kind];
    const own = resolveAtlasFrame(scene, key);
    const frame = own ?? (standIn ? resolveAtlasFrame(scene, standIn) : null);
    const at = cellFeet(item);
    // Furniture stands on its tile and sorts with the cats; one step behind its
    // own row, so a cat on a stool is drawn in front of it.
    const depth = yDepth(at.y, -1);
    if (!frame) {
      const flat = scene.add.rectangle(at.x, at.y, TILE - 4, TILE - 4, col(tint), 0.55);
      objects.push(flat.setOrigin(0.5, 1).setDepth(depth));
      continue;
    }
    const image = scene.add.image(at.x, at.y, frame.texture, frame.frame);
    image.setOrigin(0.5, 1).setDepth(depth);
    if (!own) image.setTint(col(tint));
    objects.push(image);
  }
  return objects;
}

/** Create a room stage. Cart keeps the exact original pixels/anchors. */
export function createRoomStage(
  scene: Phaser.Scene,
  tierId: ShopTierId,
  items: readonly BuildItem[] = defaultItems(tierId),
): RoomStageHandle {
  if (tierId === 'cart') return createCartRoomStage(scene);
  const objects = drawTierRoom(scene, tierId, items);
  const lights = roomLightsFor(tierId, items);
  return {
    ...roomAnchorsFor(tierId, items),
    updateLayout: () => {},
    lights: () => lights,
    destroy: () => {
      for (const obj of objects) obj.destroy();
    },
  };
}
