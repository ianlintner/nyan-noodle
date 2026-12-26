/** Shared room renderer and anchor source for every v2 shop footprint. Cart
 * delegates to the frozen cartStage so existing pixel probes stay exact; tiers
 * 2-5 are drawn from A2 tiles when present with clean A1 fallbacks. */
import type Phaser from 'phaser';
import {
  activeSeats,
  cookSpot,
  defaultItems,
  entryCell,
  getTier,
  type BuildItem,
  type ShopTierId,
} from '@nyan-noodle/sim';
import { resolveAtlasFrame } from '../boot/atlasFrame';
import { PALETTE_V2, type PaletteV2Token } from '../../theme/paletteV2';
import { DEPTH } from './depth';
import type { LightSource } from './lighting';
import { createCartStage } from './cartStage';
import type { RoomId } from '../boot/viewport';

export type Point = { x: number; y: number };
export type RoomAnchors = {
  seatFeet(seat: number): Point;
  doorFeet(): Point;
  staffAnchor(stationIndex: number): Point;
};
export interface RoomStageHandle extends RoomAnchors {
  updateLayout(cam: Phaser.Cameras.Scene2D.Camera): void;
  lights(): readonly LightSource[];
  destroy(): void;
}
const TILE = 32;
const ORIGIN = 32;
const PALETTE_BY_TIER: Readonly<Record<RoomId, PaletteV2Token>> = {
  cart: 'woodUmber',
  stall: 'bambooMid',
  'small-shop': 'tealTile',
  'ramen-bar': 'plumRose',
  'grand-hall': 'crimsonDeep',
};
const PREFIX_BY_TIER: Readonly<Record<RoomId, string>> = {
  cart: 'cart',
  stall: 'stall',
  'small-shop': 'small_shop',
  'ramen-bar': 'ramen_bar',
  'grand-hall': 'grand_hall',
};
const PROP_FALLBACK: Readonly<Record<string, string>> = {
  bar_counter: 'prop/counter',
  booth: 'prop/table',
  big_pot: 'prop/stove',
  menu_board: 'prop/wall_menu',
  koi_tank_0: 'prop/plant',
  maneki_neko_0: 'prop/plant',
};
const col = (key: PaletteV2Token): number =>
  Number.parseInt((PALETTE_V2[key] as string).slice(1), 16);

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const cellPoint = (cell: Point, extraY = 0): Point => ({
  x: ORIGIN + cell.x * TILE + TILE / 2,
  y: ORIGIN + cell.y * TILE + TILE / 2 + extraY,
});
export const CART_ANCHORS: RoomAnchors = {
  seatFeet: (seat) => ({ x: 80 + Math.min(Math.max(0, seat), 1) * 64, y: 160 }),
  doorFeet: () => ({ x: 112, y: 224 }),
  staffAnchor: (idx) => ({
    x: [72, 96, 128, 112, 160][idx] ?? 112,
    y: idx === 3 ? 196 : 112,
  }),
};

/** Cart stage: same pixels as cartStage.ts, exact frozen anchors and lights. */
function createCartRoomStage(scene: Phaser.Scene): RoomStageHandle {
  const stage = createCartStage(scene);
  return {
    ...CART_ANCHORS,
    updateLayout: () => {},
    lights: () => [
      { x: 56, y: 48, kind: 'lantern' },
      { x: 112, y: 48, kind: 'stove' },
      { x: 168, y: 48, kind: 'lantern' },
    ],
    destroy: () => stage.destroy(),
  };
}

/** Tiled band: atlas frames when A2 has landed, A1 cart tile + tier tint otherwise. */
function tiledBand(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  key: string,
  fallbackKey: string,
  tint: PaletteV2Token,
  depth: number,
  objects: Phaser.GameObjects.GameObject[],
): void {
  const resolved = resolveAtlasFrame(scene, key) ?? resolveAtlasFrame(scene, fallbackKey);
  if (resolved) {
    const tile = scene.add
      .tileSprite(x, y, w, h, resolved.texture, resolved.frame)
      .setOrigin(0)
      .setDepth(depth);
    if (!resolveAtlasFrame(scene, key)) tile.setTint(col(tint));
    objects.push(tile);
  } else {
    objects.push(scene.add.rectangle(x, y, w, h, col(tint), 0.38).setOrigin(0).setDepth(depth));
  }
}

function drawTierRoom(
  scene: Phaser.Scene,
  tierId: RoomId,
  items: readonly BuildItem[],
  objects: Phaser.GameObjects.GameObject[],
): void {
  const tier = getTier(tierId);
  const gw = tier.gridWidth;
  const gh = tier.gridHeight;
  const prefix = PREFIX_BY_TIER[tierId];
  const tint = PALETTE_BY_TIER[tierId];
  const width = gw * TILE;
  const eave = resolveAtlasFrame(scene, `tile/${prefix}_eave_0`);
  if (eave)
    tiledBand(
      scene,
      0,
      0,
      (gw + 2) * TILE,
      TILE,
      `tile/${prefix}_eave_0`,
      'tile/cart_eave_0',
      tint,
      DEPTH.SKY + 2,
      objects,
    );
  else
    objects.push(
      scene.add
        .rectangle(0, 0, (gw + 2) * TILE, TILE, col(tint), 0.65)
        .setOrigin(0)
        .setDepth(DEPTH.SKY + 2),
    );
  // Interior floor: (gw+2)x(gh+2) with the 32-texel side margin included.
  tiledBand(
    scene,
    0,
    ORIGIN,
    (gw + 2) * TILE,
    (gh + 1) * TILE,
    `tile/${prefix}_floor_0`,
    'tile/cart_floor_0',
    tint,
    DEPTH.FLOOR - 1,
    objects,
  );
  tiledBand(
    scene,
    0,
    TILE,
    TILE,
    gh * TILE,
    `tile/${prefix}_wall_0`,
    'tile/cart_wall_0',
    tint,
    DEPTH.WALL - 2,
    objects,
  );
  tiledBand(
    scene,
    width + TILE,
    TILE,
    TILE,
    gh * TILE,
    `tile/${prefix}_wall_1`,
    'tile/cart_wall_1',
    tint,
    DEPTH.WALL - 2,
    objects,
  );
  const entry = entryCell(tierId);
  tiledBand(
    scene,
    ORIGIN + entry.x * TILE,
    ORIGIN + (gh - 1) * TILE,
    TILE,
    TILE,
    `tile/${prefix}_threshold_0`,
    'tile/cart_floor_3',
    tint,
    DEPTH.FLOOR,
    objects,
  );
  // Props from sim items, with A2 names mapped back to A1 fallbacks.
  for (const item of items) {
    const key = `prop/${item.kind}`;
    const resolved =
      resolveAtlasFrame(scene, key) ?? resolveAtlasFrame(scene, PROP_FALLBACK[item.kind] ?? '');
    const at = cellPoint(item, 0);
    if (resolved) {
      const sprite = scene.add
        .image(at.x, at.y, resolved.texture, resolved.frame)
        .setDepth(DEPTH.WALL + 1);
      if (!resolveAtlasFrame(scene, key)) sprite.setTint(col(tint));
      objects.push(sprite);
    } else {
      objects.push(
        scene.add
          .rectangle(at.x, at.y, TILE - 4, TILE - 4, col(tint), 0.55)
          .setDepth(DEPTH.WALL + 1),
      );
    }
  }
}
/** Pure anchor source for a tier; shared with createRoomStage and tests. */
export function roomAnchorsFor(tierId: ShopTierId, items: readonly BuildItem[]): RoomAnchors {
  const tier = getTier(tierId);
  const seats = activeSeats(tierId, items);
  const entry = entryCell(tierId);
  const doorFeet = (): Point => cellPoint({ x: entry.x, y: entry.y + 1 });
  const seatFeet = (seat: number): Point => {
    const stool = seats[Math.min(Math.max(0, seat), seats.length - 1)];
    return stool ? cellPoint(stool, TILE / 2) : doorFeet();
  };
  const stoves = items.filter((i) => i.kind === 'stove');
  return {
    doorFeet,
    seatFeet,
    staffAnchor: (idx) => {
      if (idx === 3) return cellPoint(entry);
      const cookSlot = idx === 4 ? 3 : idx;
      const line = stoves.length ? stoves : [{ x: Math.floor(tier.gridWidth / 2), y: 0 }];
      const stove = line[((cookSlot % line.length) + line.length) % line.length]!;
      const spot = cookSpot(stove);
      const spotPoint = cellPoint(spot);
      const ring = Math.floor(cookSlot / line.length);
      const dx =
        ring > 0
          ? clamp(
              (ring % 2 === 1 ? 1 : -1) * 14 * Math.ceil(ring / 2),
              ORIGIN - spotPoint.x + 16,
              ORIGIN + tier.gridWidth * TILE - 16 - spotPoint.x,
            )
          : 0;
      return { x: spotPoint.x + dx, y: spotPoint.y };
    },
  };
}
/** Create a room stage. Cart keeps the exact original pixels/anchors. */
export function createRoomStage(
  scene: Phaser.Scene,
  tierId: ShopTierId,
  items: readonly BuildItem[] = defaultItems(tierId),
): RoomStageHandle {
  if (tierId === 'cart') return createCartRoomStage(scene);
  const objects: Phaser.GameObjects.GameObject[] = [];
  drawTierRoom(scene, tierId, items, objects);
  const anchors = roomAnchorsFor(tierId, items);
  const tier = getTier(tierId);
  const lights: readonly LightSource[] = [
    { x: ORIGIN + 16, y: ORIGIN + 16, kind: 'lantern' },
    {
      x: ORIGIN + Math.floor(tier.gridWidth / 2) * TILE + 16,
      y: ORIGIN + 16,
      kind: 'stove',
    },
    { x: ORIGIN + (tier.gridWidth - 1) * TILE + 16, y: ORIGIN + 16, kind: 'lantern' },
  ];
  return {
    ...anchors,
    updateLayout: () => {},
    lights: () => lights,
    destroy: () => {
      for (const obj of objects) obj.destroy();
    },
  };
}
