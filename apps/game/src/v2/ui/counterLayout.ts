/**
 * G3.3 pure counter dock geometry. All values are integer UI px relative to
 * the UI screen; the dock rect is layout(vp).counterDock. Row 1 holds the
 * action buttons, row 2 holds the focused order's required toppings only.
 */
import type { Rect } from '../boot/viewport';

export const COUNTER_SLOT = 32;
export const COUNTER_PAD = 8;
export const COUNTER_GAP = 8;
export const COUNTER_STRIDE = COUNTER_SLOT + COUNTER_GAP;

export type CounterSlotId =
  | 'counter.pot'
  | 'counter.serve'
  | 'counter.basket'
  | 'counter.sweep'
  | 'counter.event'
  | `counter.top.${number}`;

export type CounterSlot = { readonly id: CounterSlotId; readonly rect: Rect };
export type CounterSlots = {
  readonly row1: readonly CounterSlot[];
  readonly row2: readonly CounterSlot[];
};

export type CounterLayoutOpts = {
  readonly manualServe: boolean;
  readonly phase: 'lull' | 'rush' | 'lastCall' | 'closed';
  readonly hasBroth: boolean;
  readonly hasNoodles: boolean;
  readonly toppingCount: number;
  readonly hasActiveEvent: boolean;
};

const slot = (id: CounterSlotId, x: number, y: number): CounterSlot => ({
  id,
  rect: { x, y, w: COUNTER_SLOT, h: COUNTER_SLOT },
});

/** Row 1: serve/sweep/event conditionally replace pot/basket. */
export function row1Slots(opts: CounterLayoutOpts): readonly CounterSlotId[] {
  const out: CounterSlotId[] = [
    opts.manualServe && opts.hasBroth && opts.hasNoodles ? 'counter.serve' : 'counter.pot',
    opts.phase === 'lastCall' && (!opts.hasBroth || opts.hasNoodles)
      ? 'counter.sweep'
      : 'counter.basket',
  ];
  if (opts.hasActiveEvent) out.push('counter.event');
  return out;
}

/** Row 2: only the focused order's required toppings, in array order. */
export function row2Slots(count: number): readonly CounterSlotId[] {
  const n = Math.min(4, Math.max(0, Math.floor(count)));
  return Array.from({ length: n }, (_, i) => `counter.top.${i}` as CounterSlotId);
}

/** Place every visible control inside counterRect with 8 UI px padding/gaps. */
export function layoutCounter(counterRect: Rect, opts: CounterLayoutOpts): CounterSlots {
  const x0 = counterRect.x + COUNTER_PAD;
  const y1 = counterRect.y + COUNTER_PAD;
  const y2 = counterRect.y + COUNTER_PAD + COUNTER_STRIDE;
  return {
    row1: row1Slots(opts).map((id, i) => slot(id, x0 + i * COUNTER_STRIDE, y1)),
    row2: row2Slots(opts.toppingCount).map((id, i) => slot(id, x0 + i * COUNTER_STRIDE, y2)),
  };
}

export function allCounterSlots(slots: CounterSlots): readonly CounterSlot[] {
  return [...slots.row1, ...slots.row2];
}
