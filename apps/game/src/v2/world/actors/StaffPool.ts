/**
 * NN-G4.3 hired staff actors. One stable actor per station, standing at
 * `getRoomAnchors().staffAnchor(idx)`. Prefers the A2.3 uniform frames when
 * the atlas has them (apron at L1-2, happi at L3-4, master at L5) layered over
 * the cat coat, and falls back cleanly to A1 coats + accessory frames.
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
/** Roles that walk a ready bowl out to a cat instead of idling. */
const CARRIERS: readonly StaffState['role'][] = ['floor', 'all-round'];
export const STAFF_COATS: readonly V2Coat[] = ['grey', 'tabby', 'tabby', 'black', 'white'];
/** A1 fallback accessory per hire, used only when the A2.3 uniform is absent. */
export const STAFF_ACCESSORIES: readonly string[] = ['scarf', 'apron', 'bow', 'bell', 'apron'];
const ANIM_FRAMES = 4;
export type StaffAnim = 'cook' | 'carry' | 'idle';
/** Deterministic frame phase per anim (sim ticks run at 10/s, like CatActor). */
export const STAFF_ANIM_FPS: Readonly<Record<StaffAnim, number>> = {
  idle: 4,
  cook: 8,
  carry: 6,
};
export type StaffVisual = {
  readonly coat: V2Coat;
  /** A2.3 uniform overlay: apron (L1-2), happi (L3-4), master (L5). */
  readonly uniform: string;
  /** A1 fallback accessory when the uniform frame is missing from the atlas. */
  readonly accessory: string;
  readonly anim: StaffAnim;
  readonly frame: number;
};

/**
 * Pure visual choice for one station. Pep and an armed station timer are read
 * against the current `tick` (never against 0), so a finished Pep stops the
 * cook pose. Once the sim closes the day its tick freezes, so `closed` stops
 * the cook pose too (the station timers would never expire). A floor/all-round
 * hire between orders plays `carry`; the rest idle unless they are cooking.
 */
export function staffVisual(
  staff: Pick<StaffState, 'level' | 'busyUntilTick' | 'pepUntilTick'> & {
    readonly role?: StaffState['role'];
  },
  idx: number,
  tick = 0,
  closed = false,
): StaffVisual {
  const i = Math.min(STAFF_COATS.length - 1, Math.max(0, Math.floor(idx)));
  const coat = STAFF_COATS[i] ?? 'grey';
  const level = Math.max(1, Math.floor(staff.level));
  const uniform = level >= 5 ? 'uniform_master' : level >= 3 ? 'uniform_happi' : 'apron';
  const accessory = STAFF_ACCESSORIES[i] ?? 'scarf';
  const cooking = !closed && (staff.pepUntilTick > tick || staff.busyUntilTick > tick);
  const carrier = !!staff.role && CARRIERS.includes(staff.role);
  const anim: StaffAnim = cooking ? 'cook' : carrier ? 'carry' : 'idle';
  return { coat, uniform, accessory, anim, frame: 0 };
}

/** First atlas frame that exists for the chosen anim, else idle, else slurp. */
export function staffFrame(
  visual: Pick<StaffVisual, 'coat' | 'anim' | 'frame'>,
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

/** Ordered overlay candidates: the A2.3 uniform first, then the A1 accessory. */
export function staffAccentKeys(
  visual: Pick<StaffVisual, 'uniform' | 'accessory'>,
): readonly string[] {
  return [`acc/${visual.uniform}`, `acc/${visual.accessory}`];
}

/**
 * Which accent frame to draw over the coat: the A2.3 uniform when the atlas
 * has it, else the hire's A1 accessory, else nothing. An L3+ hire whose
 * uniform frame is missing still gets its accessory rather than going bare.
 */
export function staffAccentFrame(
  visual: Pick<StaffVisual, 'uniform' | 'accessory'>,
  available: (key: string) => boolean,
): string | null {
  return staffAccentKeys(visual).find((key) => available(key)) ?? null;
}

/** Frame phase for one anim at a sim tick. */
export function staffAnimFrame(anim: StaffAnim, tick: number): number {
  return Math.floor((Math.max(0, tick) * STAFF_ANIM_FPS[anim]) / 10) % ANIM_FRAMES;
}

export type StaffActorHandle = {
  readonly staffId: number;
  update(
    staff: StaffState | undefined,
    tick: number,
    idx: number,
    ready: boolean,
    closed?: boolean,
  ): void;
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
  /** Uniform over the coat when the atlas has it; otherwise the A1 accessory. */
  const showAccent = (visual: StaffVisual, at: Point, depth: number): void => {
    const key = staffAccentFrame(visual, (k) => frame(k) !== null);
    if (key && use(accent, key)) accent.setPosition(at.x, at.y).setDepth(depth + 1);
    else accent.setVisible(false);
  };

  return {
    get staffId() {
      return staffId;
    },
    update(staff, tick, idx, ready, closed = false) {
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
      const visual = staffVisual(staff, idx, tick, closed);
      const at = { x: Math.round(feet.x), y: Math.round(feet.y - 22) };
      sprite.setPosition(at.x, at.y);
      sprite.setDepth(yDepth(feet.y));
      const frameAt = staffAnimFrame(visual.anim, tick);
      const key = staffFrame({ ...visual, frame: frameAt }, (k) => frame(k) !== null);
      if (use(sprite, key)) fallback.setVisible(false);
      else {
        sprite.setVisible(false);
        fallback.setPosition(at.x, at.y).setDepth(sprite.depth).setVisible(true);
      }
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
  sync(staff: readonly StaffState[], tick: number, service: boolean, closed?: boolean): void;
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
    sync(staff, tick, service, closed = false) {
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
        actor.update(s, tick, idx, tick >= s.pepCooldownUntilTick, closed);
      });
    },
    feetOf: (idx) => actors.get(idx)?.worldAnchor() ?? null,
    destroy() {
      for (const actor of actors.values()) actor.destroy();
      actors.clear();
    },
  };
}
