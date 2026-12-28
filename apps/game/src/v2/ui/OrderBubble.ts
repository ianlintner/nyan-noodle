/** G3.2 order bubble: 3-char ASCII recipe code or '...' when the cat is sleepy. */
import type Phaser from 'phaser';
import { createBubble, BUBBLE_H, BUBBLE_W } from './kit/bubble';
import type { WorldZone } from './worldTargets';
import type { LiveBridge } from '../meta/liveBridge';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { hexToNumber } from '../../theme/palette';
import { createPixelText, destroyPixelText } from './text';

type CatVisit = ReturnType<LiveBridge['getState']>['day'] extends infer D
  ? D extends { cats: readonly (infer C)[] }
    ? C
    : never
  : never;

const RECIPE_CODE: Readonly<Record<string, string>> = {
  shoyu: 'SHO',
  miso: 'MIS',
  tonkotsu: 'TON',
};

/** All displayed glyphs are ASCII 32..126; '...' uses three ASCII periods. */
export function orderText(cat: CatVisit, yawnTicks: number): string {
  if (cat.state === 'waiting' && cat.waitTicks >= yawnTicks) return '...';
  return RECIPE_CODE[cat.recipeId] ?? 'SHO';
}

/** Order bubble handle. `planWorldTargets` decides where every bubble goes. */
export type OrderBubbleHandle = {
  /** Show the bubble as planned, or hide it; `goldRim` adds the player's priority frame. */
  sync(plan: Pick<WorldZone, 'bubble' | 'tail'> | null, text: string, goldRim?: boolean): void;
  destroy(): void;
};

/** Depth of the rim and `*` marker above the live bubble container. */
export function goldRimDepth(liveDepth: number): { rim: number; marker: number } {
  const d = (liveDepth ?? 0) + 1;
  return { rim: d, marker: d + 1 };
}

export function createOrderBubble(scene: Phaser.Scene, id: string): OrderBubbleHandle {
  let current = 'SHO';
  let bubble = createBubble(scene, { id, x: 0, y: 0, text: current });
  // Gold-rim treatment lives here rather than in the shared kit (kit/bubble.ts
  // is owned by another lane): a crisp 2px brothGold perimeter plus an ASCII
  // `*` marker so the player's priority bowl is unmistakable.
  const rim = scene.add.graphics();
  rim.setVisible(false);
  const markerId = `${id}.goldMarker`;
  let marker: Phaser.GameObjects.BitmapText | null = null;
  let rimOn = false;
  let lastAt = { x: 0, y: 0, tail: Math.floor(BUBBLE_W / 2) };

  const clearRim = (): void => {
    rim.clear();
    if (marker) {
      destroyPixelText(markerId, marker);
      marker = null;
    }
  };
  /**
   * The rim is a sibling of the bubble container, so a recipe-text rebuild (which
   * replaces the container at the same depth) must not bury it. Keep the rim and
   * the `*` marker one and two levels above the *live* container, every sync.
   */
  const raiseRim = (): void => {
    const at = goldRimDepth(bubble.container.depth);
    rim.setDepth(at.rim);
    if (marker) marker.setDepth(at.marker);
  };
  const drawRim = (at: { x: number; y: number }): void => {
    clearRim();
    rim.lineStyle(2, hexToNumber(PALETTE_V2.brothGold), 1);
    rim.strokeRect(at.x + 1, at.y + 1, BUBBLE_W - 2, BUBBLE_H - 2);
    const rect = { x: at.x, y: at.y, w: BUBBLE_W, h: BUBBLE_H };
    marker = createPixelText(scene, {
      id: markerId,
      x: at.x + BUBBLE_W - 9,
      y: at.y + 2,
      text: '*',
      role: 'body',
      color: 'ink',
      parentRect: rect,
    });
  };
  /** Draw the frame if the bubble's place or the gold-rim state changed. */
  const paintRim = (gold: boolean, at: { x: number; y: number; tail: number }): void => {
    const moved = at.x !== lastAt.x || at.y !== lastAt.y || at.tail !== lastAt.tail;
    lastAt = at;
    if (!gold) {
      if (rimOn) clearRim();
      rim.setVisible(false);
      rimOn = false;
      return;
    }
    if (!rimOn || moved) drawRim(at);
    rimOn = true;
    raiseRim();
    rim.setVisible(true);
  };
  return {
    sync(plan, text, goldRim = false) {
      if (!plan) {
        bubble.setVisible(false);
        clearRim();
        rim.setVisible(false);
        rimOn = false;
        return;
      }
      const { x, y } = plan.bubble;
      if (text !== current) {
        current = text;
        bubble.destroy();
        bubble = createBubble(scene, { id, x, y, text: current });
      }
      bubble.setPosition(x, y, plan.tail);
      bubble.setVisible(true);
      paintRim(goldRim, { x, y, tail: plan.tail });
    },
    destroy() {
      clearRim();
      rim.destroy();
      bubble.destroy();
    },
  };
}
