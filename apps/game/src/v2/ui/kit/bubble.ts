/** G1.5 speech bubble (27x17) with a pointer that ends on its cat.
 * Non-interactive visual; no target registration. */
import type Phaser from 'phaser';
import type { Rect } from '../../boot/viewport';
import { SLICE_SKINS, makeSlice, sliceColor } from './nineSlice';
import { setTextVisible } from '../audit';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';

export type BubbleOptions = { id: string; x: number; y: number; text: string; tail?: boolean };
/** Narrower than any tap box: wherever four boxes fit, four bubbles fit too. */
export const BUBBLE_W = 27;
export const BUBBLE_H = 19;
/** The pointer hangs below the body and ends in a single pixel. */
export const BUBBLE_TAIL_H = 3;
/** How close to the left or right edge of the body the tip of the pointer may be. */
export const TAIL_INSET = 4;
/** Top-left of the bubble label inside its body (UI px). */
export const BUBBLE_LABEL_INSET = { x: 5, y: 6 } as const;

/** Label box for the longest order code ('SHO', 3 chars). */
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
export const BUBBLE_ZONE_GAP = 1;

/**
 * Pure placement: the top-left of a bubble whose pointer ends just above `tip`
 * (UI px). It is moved into the stage frame where needed, and it is a whole
 * number of UI px, like its text, so that the two never drift apart.
 */
export function bubbleAt(
  tip: { readonly x: number; readonly y: number },
  stageUi: Rect,
): { x: number; y: number } {
  const into = (v: number, from: number, size: number): number => {
    const first = Math.ceil(from);
    return Math.max(first, Math.min(Math.max(first, Math.floor(from + size)), Math.round(v)));
  };
  return {
    x: into(tip.x - BUBBLE_W / 2, stageUi.x, stageUi.w - BUBBLE_W),
    y: into(tip.y - BUBBLE_ZONE_GAP - BUBBLE_TAIL_H - BUBBLE_H, stageUi.y, stageUi.h - BUBBLE_H),
  };
}

/** Where the tip of the pointer lands inside the body, for something at `x` (UI px). */
export const tailAnchorX = (bubbleX: number, anchorX: number): number =>
  Math.max(TAIL_INSET, Math.min(BUBBLE_W - 1 - TAIL_INSET, Math.floor(anchorX - bubbleX)));

/** The pointer, open to the body above it. Its tip is the pixel at (0, 2). */
function makePointer(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const gfx = scene.add.graphics();
  gfx.fillStyle(sliceColor(SLICE_SKINS.bubble_cream.edge));
  for (let row = 0; row < BUBBLE_TAIL_H; row++) gfx.fillRect(row - 2, row, 5 - 2 * row, 1);
  gfx.fillStyle(sliceColor(SLICE_SKINS.bubble_cream.fill));
  gfx.fillRect(-2, -2, 5, 2).fillRect(-1, 0, 3, 1).fillRect(0, 1, 1, 1);
  return gfx;
}

export function createBubble(
  scene: Phaser.Scene,
  options: BubbleOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  /** `tail` is the local x where the pointer's tip lands. */
  setPosition(x: number, y: number, tail?: number): void;
  setTailAnchor(anchorX: number): void;
  destroy(): void;
} {
  const { id, x, y, text } = options;
  let currentX = x;
  const container = scene.add.container(x, y);
  container.add(makeSlice(scene, SLICE_SKINS.bubble_cream, BUBBLE_W, BUBBLE_H));
  const pointer = makePointer(scene).setPosition(Math.floor(BUBBLE_W / 2), BUBBLE_H);
  container.add(pointer);
  if (options.tail === false) pointer.setVisible(false);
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
    setPosition: (nx: number, ny: number, tail?: number) => {
      currentX = nx;
      container.setPosition(nx, ny);
      pointer.setX(tail ?? Math.floor(BUBBLE_W / 2));
      setPixelTextPosition(
        label,
        `${id}.label`,
        nx + BUBBLE_LABEL_INSET.x,
        ny + BUBBLE_LABEL_INSET.y,
        { x: nx, y: ny, w: BUBBLE_W, h: BUBBLE_H },
        text,
        7,
      );
    },
    setTailAnchor: (anchorX: number) => {
      pointer.setX(tailAnchorX(currentX, anchorX));
    },
    destroy: () => {
      destroyPixelText(`${id}.label`, label);
      container.destroy();
    },
  };
}
