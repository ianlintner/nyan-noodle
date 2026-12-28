/** G3.2 order bubble: 3-char ASCII recipe code or '...' when the cat is sleepy. */
import type Phaser from 'phaser';
import { createBubble } from './kit/bubble';
import type { WorldZone } from './worldTargets';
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

/** Order bubble handle. `planWorldTargets` decides where every bubble goes. */
export type OrderBubbleHandle = {
  /** Show the bubble as planned, or hide it. */
  sync(plan: Pick<WorldZone, 'bubble' | 'tail'> | null, text: string): void;
  destroy(): void;
};

export function createOrderBubble(scene: Phaser.Scene, id: string): OrderBubbleHandle {
  let current = 'SHO';
  let bubble = createBubble(scene, { id, x: 0, y: 0, text: current });
  return {
    sync(plan, text) {
      if (!plan) {
        bubble.setVisible(false);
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
    },
    destroy() {
      bubble.destroy();
    },
  };
}
