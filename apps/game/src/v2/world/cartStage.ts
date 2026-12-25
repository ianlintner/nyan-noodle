/**
 * Street Cart stage: Y-sorted floor, wall, alley backdrop and starting furniture.
 * All coordinates are room texels; the world camera clips/scales them.
 */
import type Phaser from 'phaser';
import { defaultItems } from '@nyan-noodle/sim';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { drawFallbackPrimitive, resolveAtlasFrame, rigLoadState } from '../boot/atlasFrame';
import { ROOM_SIZES } from '../boot/viewport';
import { DEPTH, yDepth } from './depth';

const ROOM_ORIGIN = { x: 0, y: 0 } as const;
const CELL = 32;
const GRID_W = 5;
const GRID_H = 4;

const FURNITURE_KEY_MAP: Record<string, string> = {
  stove: 'prop/stove',
  lantern: 'prop/lantern_bracket',
  plant: 'prop/plant',
  counter: 'prop/counter',
  stool: 'prop/stool',
  table: 'prop/table',
};

const col = (hex: string): number => Number.parseInt(hex.slice(1), 16);

export interface CartStageHandle {
  updateLayout(cam: Phaser.Cameras.Scene2D.Camera): void;
  destroy(): void;
}

/** Deterministic floor variation, matching the sim's 5x4 cart grid. */
export function floorVariant(tx: number, ty: number): number {
  return (tx * 7 + ty * 13) & 3;
}

function place(
  scene: Phaser.Scene,
  objects: Phaser.GameObjects.GameObject[],
  key: string,
  x: number,
  y: number,
  depth: number,
  originX = 0,
  originY = 0,
): void {
  const resolved = resolveAtlasFrame(scene, key);
  if (!resolved) {
    objects.push(drawFallbackPrimitive(scene, x, y, key).setDepth(depth));
    return;
  }
  objects.push(
    scene.add
      .image(x, y, resolved.texture, resolved.frame)
      .setOrigin(originX, originY)
      .setDepth(depth),
  );
}

/** Build the cart stage. Safe to call once per WorldScene.create(). */
export function createCartStage(scene: Phaser.Scene): CartStageHandle {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const bg: (Phaser.GameObjects.TileSprite | Phaser.GameObjects.Rectangle)[] = [];
  const room = ROOM_SIZES.cart;
  const state = rigLoadState(scene);
  // Two-level fallback rule: render nothing while the loader is in flight.
  if (state.finished) {
    // Full-room floor backdrop. Previously a flat shadowSlate plate here left a
    // large untextured grey block wherever the 5x4 sim-grid tiles did not reach
    // (y >= 128 and x >= 160), covering the street on desktop and most of the
    // stage on phones. Repeating the baked floor frame keeps the same depth
    // band while giving the whole room a coherent tiled surface.
    const floorFrame = resolveAtlasFrame(scene, 'tile/cart_floor_0');
    const plate = floorFrame
      ? scene.add
          .tileSprite(
            ROOM_ORIGIN.x,
            ROOM_ORIGIN.y,
            room.w,
            room.h,
            floorFrame.texture,
            floorFrame.frame,
          )
          .setOrigin(0)
          .setDepth(DEPTH.FLOOR - 1)
      : scene.add
          .rectangle(ROOM_ORIGIN.x, ROOM_ORIGIN.y, room.w, room.h, col(PALETTE_V2.shadowSlate))
          .setOrigin(0)
          .setDepth(DEPTH.FLOOR - 1);
    objects.push(plate);

    // Alley: a horizontal run wide enough for any aspect ratio, refreshed on resize.
    for (let i = 0; i < 4; i++) {
      const key = `backdrop/alley_${i}`;
      const resolved = resolveAtlasFrame(scene, key);
      const y = i < 3 ? 0 : 128;
      const depths = [DEPTH.SKY, DEPTH.ALLEY_FAR, DEPTH.ALLEY_MID, DEPTH.ALLEY_NEAR];
      if (resolved) {
        const tile = scene.add
          .tileSprite(0, y, 1024, 128, resolved.texture, resolved.frame)
          .setOrigin(0)
          .setDepth(depths[i]!);
        bg.push(tile);
        objects.push(tile);
      } else {
        // Fallback sky: top 16 texels solid nightDeep; warm dusk bands below.
        const top = scene.add
          .rectangle(0, y, 1024, 16, col(PALETTE_V2.nightDeep))
          .setOrigin(0)
          .setDepth(depths[i]!);
        const lower = scene.add
          .rectangle(0, y + 16, 1024, 112, col(PALETTE_V2.duskPeriwinkle))
          .setOrigin(0)
          .setDepth(depths[i]!);
        bg.push(top, lower);
        objects.push(top, lower);
      }
    }

    for (let ty = 0; ty < GRID_H; ty++)
      for (let tx = 0; tx < GRID_W; tx++) {
        place(
          scene,
          objects,
          `tile/cart_floor_${floorVariant(tx, ty)}`,
          ROOM_ORIGIN.x + tx * CELL,
          ROOM_ORIGIN.y + ty * CELL,
          DEPTH.FLOOR,
        );
        if (ty === 0)
          place(
            scene,
            objects,
            `tile/cart_wall_${tx & 1}`,
            ROOM_ORIGIN.x + tx * CELL,
            ROOM_ORIGIN.y,
            DEPTH.WALL,
          );
      }

    for (const item of defaultItems('cart')) {
      const key = FURNITURE_KEY_MAP[item.kind];
      if (!key) continue;
      const x = ROOM_ORIGIN.x + item.x * CELL + CELL / 2;
      const y = ROOM_ORIGIN.y + item.y * CELL + CELL;
      place(scene, objects, key, x, y, yDepth(y), 0.5, 1);
    }
  }

  return {
    updateLayout(cam: Phaser.Cameras.Scene2D.Camera): void {
      if (!state.finished) return;
      const left = cam.scrollX - 256;
      const width = cam.width / cam.zoom + 512;
      for (const band of bg) {
        band.setPosition(left, band.y);
        const sprite = band as Phaser.GameObjects.TileSprite;
        if (typeof sprite.setSize === 'function') sprite.setSize(width, 128);
        else
          (band as Phaser.GameObjects.Rectangle).setSize(
            width,
            (band as Phaser.GameObjects.Rectangle).height,
          );
      }
    },
    destroy(): void {
      for (const object of objects) object.destroy();
      objects.length = 0;
    },
  };
}
