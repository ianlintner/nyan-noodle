/**
 * G3.2 v2 cat sprite. Uses `cats-0` logical frames exactly as authored by
 * scripts/art-v2/manifest.mjs: `cat/<coat>/<anim>_<n>`. No Phaser tweens.
 */
import type Phaser from 'phaser';
import type { CoatId } from '@nyan-noodle/sim';
import { live } from '@nyan-noodle/sim';
import { drawFallbackPrimitive, resolveAtlasFrame } from '../../boot/atlasFrame';
import { yDepth } from '../depth';
import { CART_ANCHORS, type Point, type RoomAnchors } from '../roomAnchors';

export const V2_COATS = ['tabby', 'grey', 'black', 'white'] as const;
export type V2Coat = (typeof V2_COATS)[number];

/** The 5th sim coat has no v2 atlas sheet; sakura cats wear white. */
export const mapCoat = (c: CoatId): V2Coat => (c === 'sakura' ? 'white' : c);

/** Cart stool cell (0,2) -> (80,160); every extra seat advances one cell. */
export const seatFeet = (seat: number): { x: number; y: number } => ({
  x: 80 + seat * 64,
  y: 96 + 2 * 32,
});

export type CatAnim = 'idle' | 'walk' | 'sit' | 'wait' | 'sleepy' | 'slurp';
export const ANIM_FRAMES: Readonly<Record<CatAnim, number>> = {
  idle: 4,
  walk: 6,
  sit: 3,
  wait: 4,
  sleepy: 4,
  slurp: 6,
};
const ANIM_FPS: Readonly<Record<CatAnim, number>> = {
  idle: 4,
  walk: 10,
  sit: 6,
  wait: 4,
  sleepy: 4,
  slurp: 8,
};

/** Single source of truth for every cats-0 frame key. */
export function catFrameKey(coat: V2Coat, anim: CatAnim | 'happy', n: number): string {
  return `cat/${coat}/${anim}_${n}`;
}

type CatState = ReturnType<typeof live.startDay>['cats'][number]['state'];
type CatVisit = ReturnType<typeof live.startDay>['cats'][number];

/** `happy_0..3` exists in the atlas but is intentionally unmapped to a CatState. */
export const CAT_ANIM: Readonly<Record<CatState, CatAnim | null>> = {
  queued: null,
  walkingIn: 'walk',
  ordering: 'sit',
  waiting: 'idle',
  eating: 'slurp',
  leaving: 'walk',
};

export function animFor(cat: CatVisit): CatAnim | null {
  if (cat.state === 'queued') return null;
  if (cat.state === 'waiting' && cat.waitTicks >= live.YAWN_WAIT_TICKS) return 'sleepy';
  return CAT_ANIM[cat.state];
}

/** Frame index from deterministic sim time: Math.floor(ticks * fps / TPS). */
export function frameFor(anim: CatAnim, stateSinceTick: number, tick: number): number {
  const elapsed = Math.max(0, tick - stateSinceTick);
  return Math.floor((elapsed * ANIM_FPS[anim]) / live.TICKS_PER_SECOND) % ANIM_FRAMES[anim];
}

/** Cats stand on their feet at `{x, y}`; 44/48 origin matches the fallback spec. */
export function anchorFor(feet: { readonly x: number; readonly y: number }): {
  x: number;
  y: number;
} {
  return { x: feet.x, y: feet.y - 22 };
}

/** Straight-line walk interpolation, from `stateSinceTick` to `durationTicks`. */
export function walkPoint(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  stateSinceTick: number,
  durationTicks: number,
  tick: number,
): { readonly x: number; readonly y: number } {
  if (durationTicks <= 0) return to;
  const t = Math.min(1, Math.max(0, (tick - stateSinceTick) / durationTicks));
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

/**
 * Where a cat's feet are right now, or null when it is not in the room.
 * `seated` is its stool; `lastInside` is where it stood before it got up, so a
 * cat walks out from its own place. A cat sent home from the queue never came
 * in, and one that has reached the door is gone.
 */
export function catFeetAt(
  cat: Pick<CatVisit, 'state' | 'stateSinceTick'>,
  tick: number,
  at: { readonly door: Point; readonly seated: Point | null; readonly lastInside: Point | null },
): Point | null {
  const { door, seated, lastInside } = at;
  if (cat.state === 'queued') return null;
  if (cat.state === 'leaving') {
    if (!lastInside || tick - cat.stateSinceTick >= live.LEAVE_TICKS) return null;
    return walkPoint(lastInside, door, cat.stateSinceTick, live.LEAVE_TICKS, tick);
  }
  if (!seated) return null;
  return cat.state === 'walkingIn'
    ? walkPoint(door, seated, cat.stateSinceTick, live.WALK_IN_TICKS, tick)
    : seated;
}

export type CatActorHandle = {
  /** Sync from the authoritative sim day. */
  update(cat: CatVisit, tick: number, seat: number | null): void;
  setVisible(v: boolean): void;
  worldAnchor(): { x: number; y: number } | null;
  /** Last known feet, kept after the cat has gone so late coins land on its stool. */
  feet(): Point | null;
  destroy(): void;
  readonly catId: number;
};

/** Stable sprite for one cat id; creation/destruction is owned by CatPool. */
export function createCatActor(
  scene: Phaser.Scene,
  cat: CatVisit,
  coat: V2Coat,
  getAnchors: () => RoomAnchors = () => CART_ANCHORS,
): CatActorHandle {
  const anchor = anchorFor(getAnchors().doorFeet());
  const sprite = scene.add.sprite(anchor.x, anchor.y, 'cats-0');
  sprite.setOrigin(0.5, 44 / 48);
  const fallback = drawFallbackPrimitive(scene, anchor.x, anchor.y, catFrameKey(coat, 'idle', 0));
  fallback.setVisible(false);
  let visible = true;
  let lastFeet: Point | null = null;
  let lastInside: Point | null = null;

  return {
    catId: cat.id,
    update(next, tick, seat) {
      const anim = animFor(next);
      const feet = catFeetAt(next, tick, {
        door: getAnchors().doorFeet(),
        seated: seat === null ? null : getAnchors().seatFeet(seat),
        lastInside,
      });
      if (!anim || !feet) {
        visible = false;
        sprite.setVisible(false);
        fallback.setVisible(false);
        return;
      }
      visible = true;
      lastFeet = feet;
      if (next.state !== 'leaving') lastInside = feet;
      const target = anchorFor(feet);
      sprite.setPosition(Math.round(target.x), Math.round(target.y));
      sprite.setDepth(yDepth(feet.y));
      if ('flipX' in sprite) (sprite as Phaser.GameObjects.Sprite).flipX = next.state === 'leaving';
      const key = catFrameKey(coat, anim, frameFor(anim, next.stateSinceTick, tick));
      const frame = resolveAtlasFrame(scene, key);
      sprite.setVisible(!!frame && visible);
      fallback.setVisible(!frame && visible);
      if (frame) {
        sprite.setTexture(frame.texture, frame.frame);
        fallback.setPosition(sprite.x, sprite.y);
      } else {
        fallback.setPosition(sprite.x, sprite.y).setDepth(sprite.depth);
      }
    },
    setVisible(v) {
      visible = v;
      sprite.setVisible(v);
      fallback.setVisible(v);
    },
    worldAnchor() {
      return visible && lastFeet ? anchorFor(lastFeet) : null;
    },
    feet: () => lastFeet,
    destroy() {
      sprite.destroy();
      fallback.destroy();
    },
  };
}
