/**
 * NN-G4.3 hired staff actors. One stable actor per station index, standing at
 * `getRoomAnchors().staffAnchor(idx)`. Prefers the A2.3 coat/uniform frames when
 * the atlas has them and falls back cleanly to A1 coats + accessory frames.
 * Zero input targets: UiScene registers `world.staff.<idx>` tap zones.
 */
import type Phaser from 'phaser';
import { drawFallbackPrimitive, resolveAtlasFrame } from '../../boot/atlasFrame';
import { PALETTE_V2 } from '../../../theme/paletteV2';
import { hexToNumber } from '../../../theme/palette';
import type { LiveBridge } from '../../meta/liveBridge';
import { yDepth } from '../depth';
import { CART_ANCHORS, type Point, type RoomAnchors } from '../roomAnchors';
import { catFrameKey, type V2Coat } from './CatActor';

type StaffState = NonNullable<ReturnType<LiveBridge['getState']>['day']>['stations'][number];

/** Momo/Taro/Mochi/Kiki/Pudding, in hire order. Sakura is not a staff coat. */
export const STAFF_COATS: readonly V2Coat[] = ['grey', 'tabby', 'tabby', 'black', 'white'];
export const STAFF_ACCESSORIES: readonly string[] = ['scarf', 'apron', 'bow', 'bell', 'apron'];

/** Which atlas accessory/anim set is available for this station's upgrade tier. */
export function staffVisual(
  staff: Pick<StaffState, 'level' | 'busyUntilTick'>,
  idx: number,
): {
  readonly coat: V2Coat;
  readonly accessory: string;
  readonly uniform: string | null;
  readonly anim: string;
} {
  const i = Math.min(STAFF_COATS.length - 1, Math.max(0, Math.floor(idx)));
  const coat = STAFF_COATS[i] ?? 'grey';
  const accessory = STAFF_ACCESSORIES[i] ?? 'scarf';
  const level = Math.max(1, Math.floor(staff.level));
  const uniform = level >= 5 ? 'uniform_master' : level >= 3 ? 'uniform_happi' : null;
  // Stand still while the bowl cooks; carry it the instant it is ready.
  const anim = staff.busyUntilTick > 0 ? 'cook' : 'idle';
  return { coat, accessory, uniform, anim };
}

export type StaffActorHandle = {
  readonly staffId: number;
  update(staff: StaffState | undefined, tick: number, idx: number, ready: boolean): void;
  setVisible(v: boolean): void;
  worldAnchor(): Point | null;
  destroy(): void;
};

/** Pure readiness: warm glow during a boost, gold pip once Pep recharges. */
export function staffPip(staff: StaffState | undefined, tick: number): boolean {
  if (!staff) return false;
  return tick >= staff.pepCooldownUntilTick;
}
export function staffPepped(staff: StaffState | undefined, tick: number): boolean {
  if (!staff) return false;
  return staff.pepUntilTick > tick;
}

export function createStaffActor(
  scene: Phaser.Scene,
  getAnchors: () => RoomAnchors = () => CART_ANCHORS,
): StaffActorHandle {
  const feet0 = getAnchors().staffAnchor(0);
  const sprite = scene.add.sprite(feet0.x, feet0.y - 22, 'cats-0');
  sprite.setOrigin(0.5, 44 / 48);
  const fallback = drawFallbackPrimitive(scene, sprite.x, sprite.y, catFrameKey('grey', 'idle', 0));
  fallback.setVisible(false);
  const glow = scene.add.graphics();
  let lastFeet: Point | null = null;
  let visible = false;
  let staffId = 0;

  const frameFor = (coat: V2Coat, uniform: string | null, anim: string) => {
    const candidates = uniform
      ? [`acc/${uniform}`, `cat/${coat}/${anim}_0`]
      : [`cat/${coat}/${anim}_0`];
    for (const key of candidates) {
      const frame = resolveAtlasFrame(scene, key);
      if (frame) return frame;
    }
    return null;
  };

  return {
    get staffId() {
      return staffId;
    },
    update(staff, tick, idx, ready) {
      if (!staff) {
        visible = false;
        sprite.setVisible(false);
        fallback.setVisible(false);
        glow.setVisible(false);
        return;
      }
      staffId = idx;
      const feet = getAnchors().staffAnchor(idx);
      lastFeet = feet;
      const visual = staffVisual(staff, idx);
      const at = { x: Math.round(feet.x), y: Math.round(feet.y - 22) };
      sprite.setPosition(at.x, at.y);
      sprite.setDepth(yDepth(feet.y));
      const found = frameFor(visual.coat, visual.uniform, visual.anim);
      if (found) {
        sprite.setTexture(found.texture, found.frame);
        sprite.setVisible(true);
        fallback.setVisible(false);
      } else {
        sprite.setVisible(false);
        fallback.setPosition(at.x, at.y).setDepth(sprite.depth).setVisible(true);
      }
      // A2 fallback: the coat primitive stands in for a missing atlas frame;
      // its scarf/apron/bow/bell accent comes from STAFF_ACCESSORIES so each
      // hired cat reads differently even before the A2.3 uniforms land.
      visible = true;
      glow.clear();
      glow.setDepth(sprite.depth + 1);
      if (staffPepped(staff, tick)) {
        glow.lineStyle(2, hexToNumber(PALETTE_V2.lanternYellow), 0.8);
        glow.strokeCircle(at.x, at.y, 20);
      }
      if (ready && staffPip(staff, tick)) {
        glow.fillStyle(hexToNumber(PALETTE_V2.brothGold), 1);
        glow.fillCircle(at.x + 13, at.y - 13, 3);
      }
      glow.setVisible(true);
    },
    setVisible(v) {
      visible = v;
      sprite.setVisible(v);
      fallback.setVisible(v);
      glow.setVisible(v);
    },
    worldAnchor: () => (visible ? lastFeet : null),
    destroy() {
      sprite.destroy();
      fallback.destroy();
      glow.destroy();
    },
  };
}

export type StaffPoolHandle = {
  sync(staff: readonly StaffState[], tick: number, service: boolean): void;
  feetOf(idx: number): Point | null;
  destroy(): void;
  readonly size: number;
};

/** One actor per station index; recycled across days like CatPool. */
export function createStaffPool(
  scene: Phaser.Scene,
  getAnchors: () => RoomAnchors = () => CART_ANCHORS,
): StaffPoolHandle {
  const actors = new Map<number, StaffActorHandle>();
  return {
    get size() {
      return actors.size;
    },
    sync(staff, tick, service) {
      const live = new Set(staff.map((_, i) => i));
      for (const [idx, actor] of actors)
        if (!live.has(idx)) {
          actor.destroy();
          actors.delete(idx);
        }
      staff.forEach((s, idx) => {
        let actor = actors.get(idx);
        if (!actor) {
          actor = createStaffActor(scene, getAnchors);
          actors.set(idx, actor);
        }
        if (!service) {
          actor.setVisible(false);
          return;
        }
        const ready = tick >= s.pepCooldownUntilTick;
        actor.update(s, tick, idx, ready);
      });
    },
    feetOf: (idx) => actors.get(idx)?.worldAnchor() ?? null,
    destroy() {
      for (const actor of actors.values()) actor.destroy();
      actors.clear();
    },
  };
}
