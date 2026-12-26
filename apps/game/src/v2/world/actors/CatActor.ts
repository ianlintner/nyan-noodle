/**
 * G3.2 v2 cat sprite. Uses `cats-0` logical frames exactly as authored by
 * scripts/art-v2/manifest.mjs: `cat/<coat>/<anim>_<n>`. No Phaser tweens.
 */
import type Phaser from 'phaser';
import type { CoatId } from '@nyan-noodle/sim';
import { live } from '@nyan-noodle/sim';
import { drawFallbackPrimitive, resolveAtlasFrame } from '../../boot/atlasFrame';
import { yDepth } from '../depth';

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

import type { RoomAnchors } from '../roomStage';

export type CatActorHandle = {
  /** Sync from the authoritative sim day. */
  update(cat: CatVisit, tick: number, seat: number | null): void;
  setVisible(v: boolean): void;
  worldAnchor(): { x: number; y: number } | null;
  destroy(): void;
  readonly catId: number;
};

/** Stable sprite for one cat id; creation/destruction is owned by CatPool. */
export function createCatActor(
  scene: Phaser.Scene,
  cat: CatVisit,
  coat: V2Coat,
  getAnchors?: () => RoomAnchors,
): CatActorHandle {
  const feetFor = (seat: number): { x: number; y: number } => {
    const a = getAnchors?.();
    return a ? a.seatFeet(seat) : seatFeet(seat);
  };
  const doorPoint = (): { x: number; y: number } => getAnchors?.().doorFeet() ?? { x: 112, y: 224 };
  const anchor = anchorFor({ x: 112, y: 128 });
  const sprite = scene.add.sprite(anchor.x, anchor.y, 'cats-0');
  sprite.setOrigin(0.5, 44 / 48);
  const fallback = drawFallbackPrimitive(scene, anchor.x, anchor.y, catFrameKey(coat, 'idle', 0));
  fallback.setVisible(false);
  let currentCat: CatVisit = cat;
  let visible = true;
  let lastX = anchor.x;
  let lastY = anchor.y;

  return {
    catId: cat.id,
    update(next, tick, seat) {
      currentCat = next;
      const anim = animFor(next);
      if (!anim) {
        visible = false;
        sprite.setVisible(false);
        fallback.setVisible(false);
        return;
      }
      visible = true;
      const seatX = seat === null ? 112 : feetFor(seat).x;
      const seatY = seat === null ? 96 : feetFor(seat).y;
      const door = doorPoint();
      const feet =
        next.state === 'walkingIn'
          ? walkPoint(door, { x: seatX, y: seatY }, next.stateSinceTick, live.WALK_IN_TICKS, tick)
          : next.state === 'leaving'
            ? walkPoint({ x: seatX, y: seatY }, door, next.stateSinceTick, live.LEAVE_TICKS, tick)
            : { x: seatX, y: seatY };
      const target = anchorFor(feet);
      lastX = target.x;
      lastY = target.y;
      sprite.setPosition(Math.round(lastX), Math.round(lastY));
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
      return visible && currentCat.state !== 'queued' ? { x: lastX, y: lastY } : null;
    },
    destroy() {
      sprite.destroy();
      fallback.destroy();
    },
  };
}
