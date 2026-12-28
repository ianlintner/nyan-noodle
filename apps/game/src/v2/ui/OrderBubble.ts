/** G3.2 order bubble: 3-char ASCII recipe code or '...' when the cat is sleepy. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { hexToNumber } from '../../theme/palette';
import { createBubble, BUBBLE_H, BUBBLE_W, bubbleAt } from './kit/bubble';
import type { LiveBridge } from '../meta/liveBridge';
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

/**
 * Order bubble handle. Placement lives in kit/bubble.ts (`bubbleAt`) so unit
 * tests exercise it without a Phaser runtime.
 */
export type OrderBubbleHandle = {
  /** `anchor` is already in UI px (the cat zone centre); no re-projection. */
  sync(
    anchor: { x: number; y: number } | null,
    text: string,
    visible: boolean,
    goldRim?: boolean,
  ): void;
  /** Top-left of the bubble (UI px); used by tests to assert containment. */
  rect(): Rect | null;
  destroy(): void;
};

export function createOrderBubble(scene: Phaser.Scene, id: string): OrderBubbleHandle {
  let current = 'SHO';
  let shown: Rect | null = null;
  let bubble = createBubble(scene, { id, x: 0, y: 0, text: current });
  // Gold-rim treatment is drawn here rather than in kit/bubble.ts (shared kit
  // is owned by another lane): a crisp 2px brothGold perimeter and an ASCII `*`
  // marker so the player's priority bowl is unmistakable.
  const rim = scene.add.graphics();
  const markerId = `${id}.goldMarker`;
  let marker: Phaser.GameObjects.BitmapText | null = null;
  /** Keep the rim over the bubble skin even after a recipe-text replacement. */
  const rimAbove = (): void => {
    const depth = (bubble.container.depth ?? 0) + 1;
    rim.setDepth(depth);
    if (marker) marker.setDepth(depth + 1);
  };
  const clearRim = (): void => {
    rim.clear();
    if (marker) {
      destroyPixelText(markerId, marker);
      marker = null;
    }
  };
  const drawRim = (at: { x: number; y: number }): void => {
    clearRim();
    rim.clear();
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
  return {
    rect: () => shown,
    sync(anchor, text, visible, goldRim) {
      const vp = scene.registry.get('v2Viewport') as ViewportModel | undefined;
      if (!anchor || !vp || !visible) {
        shown = null;
        bubble.setVisible(false);
        clearRim();
        rim.setVisible(false);
        return;
      }
      const stageUi: Rect = {
        x: vp.stage.x / vp.uiZoom,
        y: vp.stage.y / vp.uiZoom,
        w: vp.stage.w / vp.uiZoom,
        h: vp.stage.h / vp.uiZoom,
      };
      // The bubble is 36x36 and must not touch the order text: the label sits
      // at (8, 12) inside it (3 chars end at 8+17=25 of 36, 8px clear on the
      // right, 12px top and 17px bottom) and the whole bubble is lifted above
      // the zone so it clears the waiting cat's label.
      const at = bubbleAt(anchor, stageUi);
      shown = { x: at.x, y: at.y, w: BUBBLE_W, h: BUBBLE_H };
      if (text !== current) {
        current = text;
        bubble.destroy();
        bubble = createBubble(scene, { id, x: at.x, y: at.y, text: current });
      }
      bubble.setPosition(at.x, at.y);
      bubble.setVisible(true);
      if (goldRim) {
        drawRim(at);
        rimAbove();
        rim.setVisible(true);
      } else {
        clearRim();
        rim.setVisible(false);
      }
    },
    destroy() {
      clearRim();
      rim.destroy();
      bubble.destroy();
    },
  };
}
