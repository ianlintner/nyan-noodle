import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { CameraRig } from './CameraRig';

/** Minimal scene: pointer handlers plus a camera that records the requested native centre. */
function harness(mapWidth = 480, mapHeight = 270) {
  const handlers = new Map<string, (p: Phaser.Input.Pointer) => void>();
  let scale = 480;
  const centres: number[] = [];
  const scene = {
    input: {
      keyboard: { on: () => {} },
      on: (event: string, fn: (p: Phaser.Input.Pointer) => void) => handlers.set(event, fn),
    },
    get scale() {
      return { width: scale };
    },
    cameras: {
      main: {
        get scene() {
          return scene;
        },
        setSize: () => {},
        setZoom: () => {},
        centerOn: (x: number) => centres.push(x),
      },
    },
  } as unknown as Phaser.Scene;
  const rig = new CameraRig(scene, mapWidth, mapHeight);
  const emit = (event: string, x: number, y: number): void =>
    handlers.get(event)?.({ x, y } as Phaser.Input.Pointer);
  return {
    rig,
    emit,
    setScale(width: number) {
      scale = width;
    },
    get lastCenter() {
      return centres.at(-1)!;
    },
  };
}

describe('CameraRig pointer transform', () => {
  it('does not turn a DPR change mid-drag into a camera jump', () => {
    const h = harness(960, 540); // a map larger than the view, so panning is not clamped
    const before = h.lastCenter;
    h.emit('pointerdown', 200, 100);
    h.setScale(960); // a Retina display: the same native point is now at twice the canvas x
    h.emit('pointermove', 202, 100); // rebase only: no camera jump
    expect(h.lastCenter).toBeCloseTo(before, 1);
    h.emit('pointermove', 212, 100); // 10 canvas px = 5 native px in the new transform
    expect(h.lastCenter).toBeCloseTo(before - 5, 0);
  });
});
