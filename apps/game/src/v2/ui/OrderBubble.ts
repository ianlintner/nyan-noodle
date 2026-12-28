/** G3.2 order bubble: 3-char ASCII recipe code or '...' when the cat is sleepy. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { createBubble, BUBBLE_H, BUBBLE_W, bubbleAt } from './kit/bubble';
import type { LiveBridge } from '../meta/liveBridge';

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
  /** `anchor` is already in UI px (the cat zone centre); no re-projection.
   * `pointerX` is the cat's own centre, which may differ when its box slides. */
  sync(
    anchor: { x: number; y: number } | null,
    text: string,
    visible: boolean,
    pointerX?: number,
  ): void;
  /** Top-left of the bubble (UI px); used by tests to assert containment. */
  rect(): Rect | null;
  destroy(): void;
};

export function createOrderBubble(scene: Phaser.Scene, id: string): OrderBubbleHandle {
  let current = 'SHO';
  let shown: Rect | null = null;
  // One creation path: the pointer is part of every order bubble, whether the
  // order code changes or stays 'SHO' for the whole visit.
  const make = (x: number, y: number) =>
    createBubble(scene, { id, x, y, text: current, tail: true });
  let bubble = make(0, 0);
  return {
    rect: () => shown,
    sync(anchor, text, visible, pointerX = anchor?.x ?? 0) {
      const vp = scene.registry.get('v2Viewport') as ViewportModel | undefined;
      if (!anchor || !vp || !visible) {
        shown = null;
        bubble.setVisible(false);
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
        bubble = make(at.x, at.y);
      }
      bubble.setPosition(at.x, at.y);
      bubble.setTailAnchor(pointerX);
      bubble.setVisible(true);
    },
    destroy() {
      bubble.destroy();
    },
  };
}
