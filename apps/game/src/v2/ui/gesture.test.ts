/** G1.6 gesture thresholds: pure helpers and stub-object attach checks. */
import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachDrag,
  attachHold,
  attachSwipe,
  attachTap,
  classifySwipe,
  distanceCss,
  DRAG_START_CSS_PX,
  effDprOf,
  HOLD_TRIGGER_MS,
  isDragStart,
  isHold,
  isTap,
  SWIPE_MAX_MS,
  SWIPE_MIN_CSS_PX,
  SWIPE_MIN_VELOCITY_PX_PER_MS,
  TAP_SLOP_CSS_PX,
} from './gesture';

type Pointer = { x: number; y: number };
type Listener = (p: Pointer) => void;

/** Minimal Phaser-object stub: records listeners, emits synthetic pointers. */
function stub(dpr = 1) {
  const handlers = new Map<string, Listener[]>();
  const obj = {
    scene: { registry: { get: (k: string) => (k === 'v2Viewport' ? { effDpr: dpr } : undefined) } },
    on(event: string, cb: Listener) {
      handlers.set(event, [...(handlers.get(event) ?? []), cb]);
      return obj;
    },
    off(event: string, cb: Listener) {
      handlers.set(
        event,
        (handlers.get(event) ?? []).filter((f) => f !== cb),
      );
      return obj;
    },
    emit(event: string, p: Pointer) {
      for (const cb of handlers.get(event) ?? []) cb(p);
    },
    count: () => [...handlers.values()].reduce((n, list) => n + list.length, 0),
  };
  return obj;
}

afterEach(() => vi.useRealTimers());

describe('G1.6 inclusive gesture thresholds', () => {
  it('pins the exact constants from the spec', () => {
    expect([TAP_SLOP_CSS_PX, HOLD_TRIGGER_MS, DRAG_START_CSS_PX]).toEqual([10, 220, 10]);
    expect([SWIPE_MIN_CSS_PX, SWIPE_MAX_MS, SWIPE_MIN_VELOCITY_PX_PER_MS]).toEqual([40, 350, 0.25]);
  });

  it('taps at exactly 10 CSS px but not at 10.01', () => {
    expect(isTap(10, 0)).toBe(true);
    expect(isTap(6, 8)).toBe(true); // exactly 10 via 6-8-10
    expect(isTap(0, 10.01)).toBe(false);
    expect(distanceCss(3, 4)).toBe(5);
  });

  it('holds at 220 ms without a drag and stops once dragging', () => {
    expect(isHold(219, 0, 0)).toBe(false);
    expect(isHold(220, 0, 0)).toBe(true);
    expect(isHold(300, 9.9, 0)).toBe(true);
    expect(isHold(300, 10, 0)).toBe(false);
    expect(isDragStart(9.9, 0)).toBe(false);
    expect(isDragStart(10, 0)).toBe(true);
  });

  it('classifies four-way swipes with inclusive bounds', () => {
    expect(classifySwipe(40, 0, 160)).toBe('right');
    expect(classifySwipe(-40, 5, 160)).toBe('left');
    expect(classifySwipe(0, -41, 164)).toBe('up');
    expect(classifySwipe(5, 60, 150)).toBe('down');
    expect(classifySwipe(39, 0, 100)).toBeUndefined(); // too short
    expect(classifySwipe(60, 0, 351)).toBeUndefined(); // too slow in time
    expect(classifySwipe(60, 0, 0)).toBeUndefined(); // no divide-by-zero
    expect(classifySwipe(60, 0, 300)).toBeUndefined(); // 0.20 px/ms < 0.25
    expect(classifySwipe(100, 0, 400)).toBeUndefined();
  });
});

describe('attach* helpers with a plain object', () => {
  it('attachTap normalises by effDpr and detaches cleanly', () => {
    const obj = stub(3);
    const onTap = vi.fn();
    const detach = attachTap(obj as unknown as Phaser.GameObjects.GameObject, onTap);
    obj.emit('pointerdown', { x: 30, y: 30 });
    obj.emit('pointerup', { x: 33, y: 39 }); // 3/9 device px -> 1/3 CSS px
    expect(onTap).toHaveBeenCalledTimes(1);
    obj.emit('pointerdown', { x: 30, y: 30 });
    obj.emit('pointerup', { x: 30, y: 100 }); // > 10 CSS px
    expect(onTap).toHaveBeenCalledTimes(1);
    const count = obj.count();
    detach();
    expect(obj.count()).toBe(count - 4);
  });

  it('attachHold fires once after the timer and not after a drag', () => {
    vi.useFakeTimers();
    const obj = stub(2);
    const onHold = vi.fn();
    attachHold(obj as unknown as Phaser.GameObjects.GameObject, onHold);
    obj.emit('pointerdown', { x: 0, y: 0 });
    vi.advanceTimersByTime(219);
    expect(onHold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onHold).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(400);
    expect(onHold).toHaveBeenCalledTimes(1);

    const other = stub(1);
    const held = vi.fn();
    attachHold(other as unknown as Phaser.GameObjects.GameObject, held);
    other.emit('pointerdown', { x: 0, y: 0 });
    other.emit('pointermove', { x: 10, y: 0 }); // drag before hold
    vi.advanceTimersByTime(500);
    expect(held).not.toHaveBeenCalled();
  });

  it('attachDrag emits start once, moves in CSS px and ends on release', () => {
    const obj = stub(2);
    const onStart = vi.fn();
    const onMove = vi.fn();
    const onEnd = vi.fn();
    attachDrag(obj as unknown as Phaser.GameObjects.GameObject, { onStart, onMove, onEnd });
    obj.emit('pointerdown', { x: 100, y: 100 });
    obj.emit('pointermove', { x: 108, y: 100 }); // 4 CSS px: not yet
    expect(onStart).not.toHaveBeenCalled();
    obj.emit('pointermove', { x: 120, y: 100 }); // 10 CSS px: start
    expect(onStart).toHaveBeenCalledWith({ x: 10, y: 0 });
    expect(onMove).toHaveBeenLastCalledWith(10, 0);
    obj.emit('pointermove', { x: 140, y: 100 }); // 20 CSS px
    expect(onMove).toHaveBeenLastCalledWith(20, 0);
    obj.emit('pointerup', { x: 140, y: 100 });
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('attachSwipe classifies on release and reads the live effDpr', () => {
    const obj = stub(3);
    const onSwipe = vi.fn();
    attachSwipe(obj as unknown as Phaser.GameObjects.GameObject, onSwipe);
    expect(effDprOf(obj as unknown as { scene: Phaser.Scene })).toBe(3);
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    obj.emit('pointerdown', { x: 0, y: 0 });
    vi.spyOn(performance, 'now').mockReturnValue(1150);
    obj.emit('pointerup', { x: 0, y: 180 }); // 60 CSS px in 150 ms = down
    expect(onSwipe).toHaveBeenCalledWith('down');
    vi.restoreAllMocks();
  });
});
