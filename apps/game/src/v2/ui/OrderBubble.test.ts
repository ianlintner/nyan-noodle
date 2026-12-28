/** Order bubble placement: the bubble stays inside the stage, its label inside the bubble,
 *  and its pointer over what it belongs to. */
import { describe, expect, it } from 'vitest';
import { computeViewport, NO_INSETS } from '../boot/viewport';
import {
  BUBBLE_GAP,
  BUBBLE_H,
  BUBBLE_TAIL_H,
  BUBBLE_W,
  bubbleAt,
  bubbleLabelAt,
  bubbleLabelFits,
  tailAt,
} from './kit/bubble';
import type Phaser from 'phaser';
import { createOrderBubble } from './OrderBubble';

type Stub = {
  depth: number;
  visible: boolean;
  setDepth(d: number): Stub;
  getDepth(): number;
  isVisible(): boolean;
  setVisible(v: boolean): Stub;
};

/** Minimal Phaser scene mock for the real createOrderBubble/raiseRim path. */
function rig() {
  const stub = (): Stub & Record<string, unknown> => {
    const o: Stub & Record<string, unknown> = {
      depth: 0,
      visible: true,
      setDepth(d) {
        o.depth = d;
        return o;
      },
      getDepth: () => o.depth,
      isVisible: () => o.visible,
      setVisible(v) {
        o.visible = v;
        return o;
      },
      destroy: () => undefined,
    };
    return o;
  };
  const gfx: Stub[] = [];
  const markers: Stub[] = [];
  const containers: Stub[] = [];
  const adds = {
    container: () => {
      const c = stub();
      Object.assign(c, { add: () => c, setPosition: () => c });
      containers.push(c);
      return c;
    },
    nineslice: () => {
      const n = stub();
      Object.assign(n, { setOrigin: () => n });
      return n;
    },
    graphics: () => {
      const g = stub();
      Object.assign(g, {
        clear: () => g,
        lineStyle: () => g,
        strokeRect: () => g,
        fillStyle: () => g,
        fillRect: () => g,
        setPosition: () => g,
        setX: () => g,
      });
      gfx.push(g);
      return g;
    },
    bitmapText: (_x: number, _y: number, _k: string, text: string) => {
      const t = stub();
      Object.assign(t, {
        setTint: () => t,
        setOrigin: () => t,
        setX: () => t,
        setPosition: () => t,
        setText: () => t,
      });
      if (text === '*') markers.push(t);
      return t;
    },
  };
  const scene = { add: adds } as unknown as Phaser.Scene;
  return {
    scene,
    containers,
    rim: (): Stub => gfx[1]!,
    marker: (): Stub => markers[markers.length - 1]!,
  };
}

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

describe('order bubble placement', () => {
  it('keeps the label inside the bubble with a clear margin', () => {
    const label = bubbleLabelAt(0, 0);
    expect(label.x).toBeGreaterThanOrEqual(4);
    expect(label.y).toBeGreaterThanOrEqual(4);
    expect(label.x + label.w).toBeLessThanOrEqual(BUBBLE_W - 4);
    expect(label.y + label.h).toBeLessThanOrEqual(BUBBLE_H - 4);
    expect(bubbleLabelFits(0, 0)).toBe(true);
  });

  it.each(SIZES)('%s keeps the bubble inside the stage and off its cat', (label, w, h, dpr) => {
    const stage = stageUi(w, h, dpr);
    for (const fx of [0, 0.25, 0.5, 0.75, 1])
      for (const fy of [0, 0.25, 0.5, 0.75, 1]) {
        const tip = { x: stage.x + stage.w * fx, y: stage.y + stage.h * fy };
        const at = bubbleAt(tip, stage);
        expect(at.x).toBeGreaterThanOrEqual(stage.x);
        expect(at.x + BUBBLE_W).toBeLessThanOrEqual(stage.x + stage.w);
        expect(at.y).toBeGreaterThanOrEqual(stage.y);
        expect(at.y + BUBBLE_H).toBeLessThanOrEqual(stage.y + stage.h);
        expect(bubbleLabelFits(at.x, at.y), `${label} label fits`).toBe(true);
        // The label sits on whole UI px. A bubble between two of them would drift around it.
        expect([at.x % 1, at.y % 1]).toEqual([0, 0]);
        const above = at.y + BUBBLE_H + BUBBLE_TAIL_H + BUBBLE_GAP;
        if (fy > 0.25) expect(above).toBeLessThanOrEqual(tip.y + 0.5);
      }
  });

  it('points at its cat as far as the corners of the bubble allow', () => {
    expect(tailAt(113.5, 100)).toBe(13); // straight down from the middle
    expect(tailAt(106, 100)).toBe(6);
    expect([tailAt(90, 100), tailAt(140, 100)]).toEqual([4, BUBBLE_W - 5]);
  });

  it('is narrower than the tap box of a cat, so boxes that fit have bubbles that fit', () => {
    expect(BUBBLE_W).toBeLessThan(30);
    expect(BUBBLE_H + BUBBLE_TAIL_H).toBeLessThan(30);
  });

  it('draws the gold rim and its * marker above the live bubble, even after a text rebuild', () => {
    const { scene, containers, rim, marker } = rig();
    const bubble = createOrderBubble(scene, 'cat.0');
    const plan = { bubble: { x: 10, y: 20, w: BUBBLE_W, h: BUBBLE_H }, tail: 8 };
    bubble.sync(plan, 'SHO', true);
    const first = containers[0]!;
    expect(rim().getDepth()).toBeGreaterThan(first.getDepth());
    expect(marker().getDepth()).toBeGreaterThan(rim().getDepth());
    // A recipe change rebuilds the bubble container; the rim must re-raise above it.
    first.setDepth(12);
    bubble.sync(plan, 'MIS', true);
    const rebuilt = containers[1]!;
    expect(rebuilt).not.toBe(first);
    expect(rim().getDepth()).toBeGreaterThan(rebuilt.getDepth());
    expect(marker().getDepth()).toBeGreaterThan(rim().getDepth());
    expect(rim().isVisible()).toBe(true);
  });
});
