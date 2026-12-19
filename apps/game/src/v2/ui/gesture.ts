/**
 * G1.6 tap/hold/drag/swipe helpers. All thresholds and classification are
 * pure so gesture.test.ts needs neither Phaser nor real timers. Phaser pointer
 * coordinates are backing-store device px; effDpr converts them to CSS px.
 */
import type Phaser from 'phaser';
import type { ViewportModel } from '../boot/viewport';

export const TAP_SLOP_CSS_PX = 10;
export const HOLD_TRIGGER_MS = 220;
export const DRAG_START_CSS_PX = 10;
export const SWIPE_MIN_CSS_PX = 40;
export const SWIPE_MAX_MS = 350;
export const SWIPE_MIN_VELOCITY_PX_PER_MS = 0.25;

export type Point = { x: number; y: number };
export type Direction = 'left' | 'right' | 'up' | 'down';

/** Distance in CSS px from the press origin (already dpr-normalised). */
export function distanceCss(dx: number, dy: number): number {
  return Math.hypot(dx, dy);
}

/** A tap is any release within the inclusive 10 px slop. */
export function isTap(dx: number, dy: number): boolean {
  return distanceCss(dx, dy) <= TAP_SLOP_CSS_PX;
}

/** A hold fires once the press lasts at least 220 ms without a drag. */
export function isHold(elapsedMs: number, dx: number, dy: number): boolean {
  return elapsedMs >= HOLD_TRIGGER_MS && distanceCss(dx, dy) < DRAG_START_CSS_PX;
}

/** A drag begins at exactly 10 CSS px and stays latched until release. */
export function isDragStart(dx: number, dy: number): boolean {
  return distanceCss(dx, dy) >= DRAG_START_CSS_PX;
}

/** Swipe requires >= 40 px on one axis, <= 350 ms and >= 0.25 px/ms. */
export function classifySwipe(dx: number, dy: number, elapsedMs: number): Direction | undefined {
  if (elapsedMs <= 0 || elapsedMs > SWIPE_MAX_MS) return undefined;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const major = Math.max(ax, ay);
  if (major < SWIPE_MIN_CSS_PX) return undefined;
  if (major / elapsedMs < SWIPE_MIN_VELOCITY_PX_PER_MS) return undefined;
  if (ax >= ay) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

/** Monotonic clock used for hold/swipe durations. */
export function nowMs(): number {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** Convert a Phaser pointer to CSS px using the live viewport's effDpr. */
export function effDprOf(obj: { scene: Phaser.Scene }): number {
  const vp = obj.scene.registry.get('v2Viewport') as ViewportModel | undefined;
  return vp?.effDpr ?? 1;
}

type Obj = Phaser.GameObjects.GameObject & {
  on(event: string, cb: (pointer: Phaser.Input.Pointer) => void): unknown;
  off(event: string, cb: (pointer: Phaser.Input.Pointer) => void): unknown;
  once?(event: string, cb: (pointer: Phaser.Input.Pointer) => void): unknown;
};

type State = {
  active: boolean;
  downX: number;
  downY: number;
  at: number;
  dpr: number;
  dragging: boolean;
  fired: boolean;
  holdTimer?: ReturnType<typeof setTimeout>;
};

/** Shared press state machine; every attach* returns a detach handle. */
function track(
  obj: Obj,
  onDown: (s: State, p: Phaser.Input.Pointer) => void,
  onMove: (s: State, p: Phaser.Input.Pointer) => void,
  onUp: (s: State, p: Phaser.Input.Pointer) => void,
  onCancel?: (s: State) => void,
): () => void {
  const s: State = {
    active: false,
    downX: 0,
    downY: 0,
    at: 0,
    dpr: 1,
    dragging: false,
    fired: false,
  };
  const now = nowMs;
  const down = (p: Phaser.Input.Pointer): void => {
    s.active = true;
    s.downX = p.x;
    s.downY = p.y;
    s.at = now();
    s.dpr = effDprOf(obj);
    s.dragging = false;
    s.fired = false;
    onDown(s, p);
  };
  const move = (p: Phaser.Input.Pointer): void => {
    if (!s.active) return;
    onMove(s, p);
  };
  const finish = (p: Phaser.Input.Pointer): void => {
    if (!s.active) return;
    s.active = false;
    if (s.holdTimer) clearTimeout(s.holdTimer);
    onUp(s, p);
  };
  const cancel = (): void => {
    if (!s.active) return;
    s.active = false;
    if (s.holdTimer) clearTimeout(s.holdTimer);
    onCancel?.(s);
  };
  obj.on('pointerdown', down);
  obj.on('pointermove', move);
  obj.on('pointerup', finish);
  obj.on('pointerout', cancel);
  return () => {
    if (s.holdTimer) clearTimeout(s.holdTimer);
    obj.off('pointerdown', down);
    obj.off('pointermove', move);
    obj.off('pointerup', finish);
    obj.off('pointerout', cancel);
  };
}

/** Tap: fires once on release inside the inclusive 10 CSS px slop. */
export function attachTap(obj: Obj, onTap: (p: Point) => void): () => void {
  return track(
    obj,
    () => {},
    () => {},
    (s, p) => {
      const dx = (p.x - s.downX) / s.dpr;
      const dy = (p.y - s.downY) / s.dpr;
      if (isTap(dx, dy)) onTap({ x: dx, y: dy });
    },
  );
}

/** Hold: fires once at >= 220 ms if the press has not become a drag. */
export function attachHold(obj: Obj, onHold: (p: Point) => void): () => void {
  return track(
    obj,
    (s, p) => {
      s.holdTimer = setTimeout(() => {
        if (!s.active || s.fired || s.dragging) return;
        s.fired = true;
        onHold({ x: (p.x - s.downX) / s.dpr, y: (p.y - s.downY) / s.dpr });
      }, HOLD_TRIGGER_MS);
    },
    (s, p) => {
      const dx = (p.x - s.downX) / s.dpr;
      const dy = (p.y - s.downY) / s.dpr;
      if (s.fired || isDragStart(dx, dy)) {
        s.dragging = true;
        if (s.holdTimer) clearTimeout(s.holdTimer);
      }
    },
    () => {},
  );
}

/** Drag: onStart once at 10 CSS px, onMove with deltas, onEnd on release. */
export function attachDrag(
  obj: Obj,
  handlers: {
    onStart?: (p: Point) => void;
    onMove: (dxCss: number, dyCss: number) => void;
    onEnd?: () => void;
  },
): () => void {
  return track(
    obj,
    () => {},
    (s, p) => {
      const dx = (p.x - s.downX) / s.dpr;
      const dy = (p.y - s.downY) / s.dpr;
      if (!s.dragging && isDragStart(dx, dy)) {
        s.dragging = true;
        handlers.onStart?.({ x: dx, y: dy });
      }
      if (s.dragging) handlers.onMove(dx, dy);
    },
    (s) => {
      if (s.dragging) handlers.onEnd?.();
    },
    (s) => {
      if (s.dragging) handlers.onEnd?.();
    },
  );
}

/** Swipe: classified on release from distance, duration and velocity. */
export function attachSwipe(obj: Obj, onSwipe: (dir: Direction) => void): () => void {
  return track(
    obj,
    () => {},
    () => {},
    (s, p) => {
      const elapsed = nowMs() - s.at;
      const dir = classifySwipe((p.x - s.downX) / s.dpr, (p.y - s.downY) / s.dpr, elapsed);
      if (dir) onSwipe(dir);
    },
  );
}
