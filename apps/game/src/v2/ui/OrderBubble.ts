/** G3.2 order bubble: 3-char ASCII recipe code or '...' when the cat is sleepy. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { createBubble } from './kit/bubble';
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

export type OrderBubbleHandle = {
  /** `anchor` is already in UI px (the cat zone centre); no re-projection. */
  sync(anchor: { x: number; y: number } | null, text: string, visible: boolean): void;
  destroy(): void;
};

export function createOrderBubble(scene: Phaser.Scene, id: string): OrderBubbleHandle {
  let current = 'SHO';
  let bubble = createBubble(scene, { id, x: 0, y: 0, text: current });
  return {
    sync(anchor, text, visible) {
      const vp = scene.registry.get('v2Viewport') as ViewportModel | undefined;
      if (!anchor || !vp || !visible) {
        bubble.setVisible(false);
        return;
      }
      const stageUi: Rect = {
        x: vp.stage.x / vp.uiZoom,
        y: vp.stage.y / vp.uiZoom,
        w: vp.stage.w / vp.uiZoom,
        h: vp.stage.h / vp.uiZoom,
      };
      // Zone centre is at (15,15) inside a 30x30 hit target. Place the 36px
      // bubble above it with an 18px horizontal inset so it never overlaps
      // the preceding label on narrow phone layouts.
      const at = {
        x: Math.min(Math.max(anchor.x - 18, stageUi.x + 2), stageUi.x + stageUi.w - 36),
        y: Math.min(Math.max(anchor.y - 46, stageUi.y), stageUi.y + stageUi.h - 36),
      };
      if (text !== current) {
        current = text;
        bubble.destroy();
        bubble = createBubble(scene, { id, x: at.x, y: at.y, text: current });
      }
      bubble.setPosition(at.x, at.y);
      bubble.setVisible(true);
    },
    destroy() {
      bubble.destroy();
    },
  };
}
