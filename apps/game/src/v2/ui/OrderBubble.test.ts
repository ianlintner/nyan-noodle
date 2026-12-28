/** Order bubble placement: the 27x19 bubble stays inside the stage and its
 *  label never touches the bubble edge or the 30 px cat zone beneath it. */
import { describe, expect, it } from 'vitest';
import { computeViewport, NO_INSETS } from '../boot/viewport';
import {
  BUBBLE_H,
  BUBBLE_TAIL_H,
  BUBBLE_W,
  BUBBLE_ZONE_GAP,
  TAIL_INSET,
  bubbleAt,
  bubbleLabelAt,
  bubbleLabelFits,
  tailAnchorX,
} from './kit/bubble';

const SIZES: Array<[string, number, number, number]> = [
  ['phone-portrait', 390, 844, 3],
  ['phone-android', 360, 640, 3],
  ['phone-landscape', 844, 390, 3],
  ['tablet-portrait', 820, 1180, 2],
  ['desktop-1366', 1366, 768, 1],
  ['desktop-1920', 1920, 1080, 1],
  ['desktop-2560', 2560, 1440, 1],
];

const stageUi = (w: number, h: number, dpr: number) => {
  const vp = computeViewport(w, h, dpr, NO_INSETS);
  return {
    x: vp.stage.x / vp.uiZoom,
    y: vp.stage.y / vp.uiZoom,
    w: vp.stage.w / vp.uiZoom,
    h: vp.stage.h / vp.uiZoom,
  };
};

// The body bottom sits BUBBLE_ZONE_GAP + BUBBLE_TAIL_H above the tip.
const LIFT = BUBBLE_H + BUBBLE_ZONE_GAP + BUBBLE_TAIL_H;

describe('order bubble placement', () => {
  it('keeps the label inside the bubble with a clear margin', () => {
    const label = bubbleLabelAt(0, 0);
    expect(label.x).toBeGreaterThanOrEqual(4);
    expect(label.y).toBeGreaterThanOrEqual(4);
    expect(label.x + label.w).toBeLessThanOrEqual(BUBBLE_W - 4);
    expect(label.y + label.h).toBeLessThanOrEqual(BUBBLE_H - 4);
    expect(bubbleLabelFits(0, 0)).toBe(true);
  });

  it.each(SIZES)(
    '%s keeps the bubble inside the stage and clear of the zone',
    (label, w, h, dpr) => {
      const stage = stageUi(w, h, dpr);
      // Zone centres swept across the stage, including both edges.
      for (const fx of [0, 0.25, 0.5, 0.75, 1]) {
        for (const fy of [0, 0.25, 0.5, 0.75, 1]) {
          const anchor = { x: stage.x + stage.w * fx, y: stage.y + stage.h * fy };
          const at = bubbleAt(anchor, stage);
          expect(at.x).toBeGreaterThanOrEqual(stage.x);
          expect(at.x + BUBBLE_W).toBeLessThanOrEqual(stage.x + stage.w);
          expect(at.y).toBeGreaterThanOrEqual(stage.y);
          expect(at.y + BUBBLE_H).toBeLessThanOrEqual(stage.y + stage.h + 0.001);
          expect(bubbleLabelFits(at.x, at.y), `${label} label fits`).toBe(true);
          // Only bubbles placed in the normal (unclamped) lift are guaranteed
          // to clear the target centre; clamped ones stay inside the frame.
          if (at.y === anchor.y - LIFT)
            expect(at.y + BUBBLE_H).toBeLessThanOrEqual(anchor.y - BUBBLE_ZONE_GAP - BUBBLE_TAIL_H);
        }
      }
    },
  );

  it('does not overlap a neighbouring bubble in a row of four zones', () => {
    const stage = stageUi(360, 640, 3);
    const gapUi = 16;
    const step = 30 + gapUi;
    const centres = [0, 1, 2, 3].map((i) => ({
      x: stage.x + 20 + i * step + 15,
      y: stage.y + 120,
    }));
    const bubbles = centres.map((c) => bubbleAt(c, stage));
    for (let i = 1; i < bubbles.length; i++) {
      expect(bubbles[i]!.x).toBeGreaterThanOrEqual(bubbles[i - 1]!.x + BUBBLE_W);
    }
  });

  it('keeps the pointer aimed at its own cat when a bubble is clamped to an edge', () => {
    const stage = stageUi(390, 844, 3);
    const anchor = { x: stage.x + 10, y: stage.y + 60 };
    const at = bubbleAt(anchor, stage);
    expect(at.x).toBe(stage.x);
    const tipOffset = tailAnchorX(at.x, anchor.x);
    expect(tipOffset).toBeCloseTo(anchor.x - at.x, 0);
    expect(tipOffset).toBeGreaterThanOrEqual(TAIL_INSET);
    expect(tipOffset).toBeLessThanOrEqual(BUBBLE_W - 1 - TAIL_INSET);
  });

  it('gives four crowded cats four distinct pointer tips', () => {
    const stage = stageUi(390, 844, 3);
    const anchors = [30, 70, 110, 150].map((x) => ({ x: stage.x + x, y: stage.y + 60 }));
    const tips = anchors.map((a) => {
      const at = bubbleAt(a, stage);
      return at.x + tailAnchorX(at.x, a.x);
    });
    expect(new Set(tips).size).toBe(4);
    tips.forEach((tip, i) => expect(tip).toBe(anchors[i]!.x));
  });
});
