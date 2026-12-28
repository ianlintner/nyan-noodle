/**
 * NN-G4.3 hired staff actors. One stable actor per station, standing at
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

export const STAFF_COATS: readonly V2Coat[] = ['grey', 'tabby', 'tabby', 'black', 'white'];
export const STAFF_ACCESSORIES: readonly string[] = ['scarf', 'apron', 'bow', 'bell', 'apron'];
const ANIM_FRAMES = 4;

/** Which atlas accessory/anim set is available for this station's upgrade tier. */
export function staffVisual(
  staff: Pick<StaffState, 'level' | 'busyUntilTick' | 'pepUntilTick'>,
  idx: number,
): {
  readonly coat: V2Coat;
  readonly accessory: string;
  readonly uniform: string | null;
  readonly anim: string;
  readonly frame: number;
} {
  const i = Math.min(STAFF_COATS.length - 1, Math.max(0, Math.floor(idx)));
  const coat = STAFF_COATS[i] ?? 'grey';
  const level = Math.max(1, Math.floor(staff.level));
  // A2.3 uniforms layer OVER the cat coat; before they land, an apron (or the
  // cat's A1 scarf/bow/bell) distinguishes each hire.
  const uniform = level >= 5 ? 'uniform_master' : level >= 3 ? 'uniform_happi' : null;
  const accessory = level >= 3 ? 'apron' : (STAFF_ACCESSORIES[i] ?? 'scarf');
  // Stand still while cooking, carry a ready bowl, otherwise idle/slurp.
  const anim = staff.pepUntilTick > 0 ? 'cook' : staff.busyUntilTick > 0 ? 'cook' : 'idle';
  return { coat, accessory, uniform, anim, frame: 0 };
}

export function staffFrame(
  visual: Pick<ReturnType<typeof staffVisual>, 'coat' | 'anim' | 'frame'>,
  available: (key: string) => boolean,
): string {
  const f = Math.abs(Math.floor(visual.frame)) % ANIM_FRAMES;
  for (const anim of [visual.anim, 'idle', 'slurp']) {
    const key = catFrameKey(visual.coat, anim as 'idle' | 'slurp', f);
    if (available(key)) return key;
    if (f !== 0 && available(catFrameKey(visual.coat, anim as 'idle' | 'slurp', 0))) {
      return catFrameKey(visual.coat, anim as 'idle' | 'slurp', 0);
    }
  }
  return catFrameKey('grey', 'idle', 0);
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
  const accent = scene.add.sprite(feet0.x, feet0.y - 22, 'cats-0');
  accent.setOrigin(0.5, 44 / 48);
  accent.setVisible(false);
  const fallback = drawFallbackPrimitive(scene, sprite.x, sprite.y, catFrameKey('grey', 'idle', 0));
  fallback.setVisible(false);
  const glow = scene.add.graphics();
  let lastFeet: Point | null = null;
  let visible = false;
  let staffId = 0;

  const frame = (key: string) => resolveAtlasFrame(scene, key);
  const use = (target: Phaser.GameObjects.Sprite, key: string): boolean => {
    const found = frame(key);
    if (!found) return false;
    target.setTexture(found.texture, found.frame).setVisible(true);
    return true;
  };
  /** Uniform over the coat at L3+; otherwise the hire's A1 accessory. */
  const showAccent = (visual: ReturnType<typeof staffVisual>, at: Point, depth: number): void => {
    const key = visual.uniform ? `acc/${visual.uniform}` : `acc/${visual.accessory}`;
    if (frame(key) && use(accent, key)) {
      accent.setPosition(at.x, at.y).setDepth(depth + 1);
    } else if (!visual.uniform && use(accent, `acc/${STAFF_ACCESSORIES[0]}`)) {
      accent.setPosition(at.x, at.y).setDepth(depth + 1);
    } else {
      accent.setVisible(false);
    }
  };

  return {
    get staffId() {
      return staffId;
    },
    update(staff, tick, idx, ready) {
      if (!staff) {
        visible = false;
        sprite.setVisible(false);
        accent.setVisible(false);
        fallback.setVisible(false);
        glow.setVisible(false);
        return;
      }
      staffId = staff.staffId;
      const feet = getAnchors().staffAnchor(Math.min(idx, 4));
      lastFeet = feet;
      const visual = staffVisual(staff, idx);
      const at = { x: Math.round(feet.x), y: Math.round(feet.y - 22) };
      sprite.setPosition(at.x, at.y);
      sprite.setDepth(yDepth(feet.y));
      // 4-frame A2.3 cycle; A1 falls back to frame zero of idle.
      const key = staffFrame(
        { ...visual, frame: Math.floor(tick / 15) % ANIM_FRAMES },
        (k) => frame(k) !== null,
      );
      if (use(sprite, key)) fallback.setVisible(false);
      else {
        sprite.setVisible(false);
        fallback.setPosition(at.x, at.y).setDepth(sprite.depth).setVisible(true);
      }
      // A1 fallback: the coat primitive plus an accent keeps each hire distinct
      // even when neither the cook frames nor its accessory are in the atlas.
      showAccent(visual, at, sprite.depth);
      visible = true;
      glow.clear();
      glow.setDepth(sprite.depth + 2);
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
      accent.setVisible(v);
      fallback.setVisible(v);
      glow.setVisible(v);
    },
    worldAnchor: () => (visible ? lastFeet : null),
    destroy() {
      sprite.destroy();
      accent.destroy();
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
      const liveIds = new Set(staff.map((s) => s.staffId));
      for (const [idx, actor] of actors)
        if (!liveIds.has(idx)) {
          actor.destroy();
          actors.delete(idx);
        }
      staff.forEach((s, idx) => {
        let actor = actors.get(s.staffId);
        if (!actor) {
          actor = createStaffActor(scene, getAnchors);
          actors.set(s.staffId, actor);
        }
        if (!service) {
          actor.setVisible(false);
          return;
        }
        actor.update(s, tick, idx, tick >= s.pepCooldownUntilTick);
      });
    },
    feetOf: (idx) => actors.get(idx)?.worldAnchor() ?? null,
    destroy() {
      for (const actor of actors.values()) actor.destroy();
      actors.clear();
    },
  };
}
