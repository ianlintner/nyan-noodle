/** G1.5 speech bubble (36x36). Non-interactive visual; no target registration. */
import type Phaser from 'phaser';
import type { Rect } from '../../boot/viewport';
import { PALETTE } from '../../../theme/palette';
import { hexToNumber } from '../../../theme/palette';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { setTextVisible } from '../audit';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';

export type BubbleOptions = { id: string; x: number; y: number; text: string; tail?: boolean };
export const BUBBLE_W = 36;
export const BUBBLE_H = 36;
/** Top-left of the bubble label inside its 36x36 slice (UI px). */
export const BUBBLE_LABEL_INSET = { x: 8, y: 12 } as const;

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

/** Clearance between the bubble's bottom edge and the 30x30 cat zone top. */
export const BUBBLE_ZONE_GAP = 4;

/** Local x of the bubble's pointer, clamped to the slice, for a cat at `anchorX`
 * (UI px). When the bubble is clamped to a stage edge, the tip still lands as
 * close as possible to its own cat instead of the neighbour. */
export function tailAnchorX(bubbleX: number, anchorX: number): number {
  return Math.min(BUBBLE_W - 6, Math.max(6, Math.round(anchorX - bubbleX)));
}

/**
 * Pure placement for a 36x36 order bubble above a 30x30 zone whose centre is
 * `anchor` (UI px). The bubble is clamped into the stage frame and lifted so
 * its bottom edge sits `BUBBLE_ZONE_GAP` px above the zone top (anchor.y - 15),
 * keeping its label clear of the cat area.
 */
export function bubbleAt(
  anchor: { readonly x: number; readonly y: number },
  stageUi: Rect,
): { x: number; y: number } {
  const maxX = Math.max(stageUi.x, stageUi.x + stageUi.w - BUBBLE_W);
  const maxY = Math.max(stageUi.y, stageUi.y + stageUi.h - BUBBLE_H);
  const lift = 15 + BUBBLE_H + BUBBLE_ZONE_GAP;
  return {
    x: Math.min(Math.max(anchor.x - BUBBLE_W / 2, stageUi.x), maxX),
    y: Math.min(Math.max(anchor.y - lift, stageUi.y), maxY),
  };
}

export function createBubble(
  scene: Phaser.Scene,
  options: BubbleOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  setTailAnchor(anchorX: number): void;
  destroy(): void;
} {
  const { id, x, y, text } = options;
  const current = text;
  const container = scene.add.container(x, y);
  container.add(makeSlice(scene, SLICE_SKINS.bubble_cream, BUBBLE_W, BUBBLE_H));
  // A cream pointer under the slice: when the bubble slides aside, the tip
  // still lands on its own cat rather than the neighbour.
  const tail = scene.add.triangle(
    BUBBLE_W / 2,
    BUBBLE_H + 6,
    0,
    0,
    -5,
    -7,
    5,
    -7,
    hexToNumber(PALETTE.cream),
  );
  tail.setVisible(Boolean(options.tail));
  container.add(tail);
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
      tail.setVisible(v && Boolean(options.tail));
      setTextVisible(`${id}.label`, v);
    },
    setPosition: (nx: number, ny: number) => {
      container.setPosition(nx, ny);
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
    setTailAnchor: (anchorX: number) => {
      // Local x inside the 36 px slice, clamped so the triangle stays in it.
      tail.x = tailAnchorX(container.x, anchorX);
    },
    destroy: () => {
      destroyPixelText(`${id}.label`, label);
      container.destroy();
    },
  };
}
