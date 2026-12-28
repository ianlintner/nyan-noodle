/** G1.5 speech bubble: a 27x17 body around three letters and a small pointer under it.
 * Non-interactive visual; no target registration. */
import type Phaser from 'phaser';
import type { Rect } from '../../boot/viewport';
import { SLICE_SKINS, makeSlice, sliceColor } from './nineSlice';
import { setTextVisible } from '../audit';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';

export type BubbleOptions = { id: string; x: number; y: number; text: string };
/** Narrower than the 30 px tap box of a cat: where the boxes fit, the bubbles fit. */
export const BUBBLE_W = 27;
export const BUBBLE_H = 17;
/** The pointer hangs below the body and ends in a single pixel. */
export const BUBBLE_TAIL_H = 3;
/** How close to the left or right edge of the body the tip of the pointer may be. */
export const TAIL_INSET = 4;
/** Top-left of the bubble label inside its body (UI px): 5 px clear on every side. */
export const BUBBLE_LABEL_INSET = { x: 5, y: 5 } as const;

/** Label box for the longest order code ('SHO', 3 chars, 17 UI px wide). */
export const bubbleLabelAt = (x: number, y: number): Rect => ({
  x: x + BUBBLE_LABEL_INSET.x,
  y: y + BUBBLE_LABEL_INSET.y,
  w: 3 * 6 - 1,
  h: 7,
});

/** True when the label box sits fully inside the bubble with a clear margin. */
export const bubbleLabelFits = (x: number, y: number): boolean => {
  const r = bubbleLabelAt(x, y);
  return (
    r.x - x >= 4 && r.y - y >= 4 && r.x + r.w <= x + BUBBLE_W - 4 && r.y + r.h <= y + BUBBLE_H - 4
  );
};

/** Clearance between the tip of the pointer and what the bubble hangs over. */
export const BUBBLE_GAP = 1;

/**
 * Pure placement: the top-left of the body of a bubble whose pointer ends just above
 * `tip` (UI px). It is moved into the stage frame where needed, and it is a whole
 * number of UI px, like its text, so that the two never drift apart.
 */
export function bubbleAt(
  tip: { readonly x: number; readonly y: number },
  stageUi: Rect,
): { x: number; y: number } {
  return {
    x: into(tip.x - BUBBLE_W / 2, stageUi.x, stageUi.w - BUBBLE_W),
    y: into(tip.y - BUBBLE_GAP - BUBBLE_TAIL_H - BUBBLE_H, stageUi.y, stageUi.h - BUBBLE_H),
  };
}

/** The whole number next to `v` that is inside a span; the start of the span comes first. */
function into(v: number, from: number, size: number): number {
  const first = Math.ceil(from);
  return Math.max(first, Math.min(Math.max(first, Math.floor(from + size)), Math.round(v)));
}

/**
 * How far to the left and to the right the body may be so that it still hangs over `x`
 * and reaches at least `past` UI px beyond it on both sides. At the edge of the stage it
 * goes as far as the stage lets it.
 */
export function bubbleOver(x: number, past: number, stageUi: Rect): readonly [number, number] {
  const inStage = (v: number): number => into(v, stageUi.x, stageUi.w - BUBBLE_W);
  return [inStage(Math.ceil(x + past - BUBBLE_W)), inStage(Math.floor(x - past))];
}

/** Where the tip of the pointer is inside the body, for something at `x` (UI px). */
export const tailAt = (x: number, bubbleX: number): number =>
  Math.max(TAIL_INSET, Math.min(BUBBLE_W - 1 - TAIL_INSET, Math.floor(x - bubbleX)));

/** The pointer, open to the body above it. Its tip is the pixel at (0, 2), where (0, 0) is
 * the origin of the graphics object. Without the explicit origin a container gives it the
 * middle of its box, and the drawn tip would end up 2.5 px left of and 0.5 px above its
 * place. */
function makePointer(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const gfx = scene.add.graphics();
  gfx.fillStyle(sliceColor(SLICE_SKINS.bubble_cream.edge));
  for (let row = 0; row < BUBBLE_TAIL_H; row++) gfx.fillRect(row - 2, row, 5 - 2 * row, 1);
  gfx.fillStyle(sliceColor(SLICE_SKINS.bubble_cream.fill));
  gfx.fillRect(-2, -2, 5, 2).fillRect(-1, 0, 3, 1).fillRect(0, 1, 1, 1);
  gfx.setOrigin(0, 0);
  return gfx;
}

export function createBubble(
  scene: Phaser.Scene,
  options: BubbleOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  /** `tail`: where the pointer ends inside the body; see `tailAt`. */
  setPosition(x: number, y: number, tail?: number): void;
  destroy(): void;
} {
  const { id, x, y, text } = options;
  const current = text;
  const container = scene.add.container(x, y);
  container.add(makeSlice(scene, SLICE_SKINS.bubble_cream, BUBBLE_W, BUBBLE_H));
  const pointer = makePointer(scene).setPosition(Math.floor(BUBBLE_W / 2), BUBBLE_H);
  container.add(pointer);
  const label = createPixelText(scene, {
    id: `${id}.label`,
    x: x + BUBBLE_LABEL_INSET.x,
    y: y + BUBBLE_LABEL_INSET.y,
    text,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: BUBBLE_W, h: BUBBLE_H },
  });
  return {
    container,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      label.setVisible(v);
      setTextVisible(`${id}.label`, v);
    },
    setPosition: (nx: number, ny: number, tail = Math.floor(BUBBLE_W / 2)) => {
      container.setPosition(nx, ny);
      pointer.setX(tail);
      setPixelTextPosition(
        label,
        `${id}.label`,
        nx + BUBBLE_LABEL_INSET.x,
        ny + BUBBLE_LABEL_INSET.y,
        { x: nx, y: ny, w: BUBBLE_W, h: BUBBLE_H },
        current,
        7,
      );
    },
    destroy: () => {
      destroyPixelText(`${id}.label`, label);
      container.destroy();
    },
  };
}
