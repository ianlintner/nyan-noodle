/**
 * G3.3 pure counter dock geometry. All values are integer UI px relative to
 * the UI screen; the dock rect is layout(vp).counterDock. Row 1 holds the
 * action buttons, row 2 holds the focused order's required toppings only.
 * NN-G4.3: adaptive flags and the one-tap Pep slot are computed here so the
 * CounterDock renderer stays inside the 400 LOC cap.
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
  | 'counter.pep'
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
  /** NN-G4.3: which cooking steps the staff already handle on this order. */
  readonly brothAuto?: boolean;
  readonly noodlesAuto?: boolean;
  readonly toppingsAuto?: boolean;
  readonly isGoldRim?: boolean;
  /** Staff id whose Pep cooldown is ready, or null when nobody can be pepped. */
  readonly readyPepStaffId?: number | null;
};

const slot = (id: CounterSlotId, x: number, y: number): CounterSlot => ({
  id,
  rect: { x, y, w: COUNTER_SLOT, h: COUNTER_SLOT },
});

/**
 * Row 1: serve/sweep/event conditionally replace pot/basket. Pep takes the
 * fourth slot only when no event owns it, so a live event always wins the
 * space and both controls never overlap.
 */
export function row1Slots(opts: CounterLayoutOpts): readonly CounterSlotId[] {
  const out: CounterSlotId[] = [
    opts.manualServe && opts.hasBroth && opts.hasNoodles ? 'counter.serve' : 'counter.pot',
    opts.phase === 'lastCall' && (!opts.hasBroth || opts.hasNoodles)
      ? 'counter.sweep'
      : 'counter.basket',
  ];
  if (opts.hasActiveEvent) out.push('counter.event');
  else if (opts.readyPepStaffId !== null && opts.readyPepStaffId !== undefined)
    out.push('counter.pep');
  return out;
}

/** Row 2: only the focused order's required toppings, in array order. */
export function row2Slots(count: number): readonly CounterSlotId[] {
  const n = Math.min(4, Math.max(0, Math.floor(count)));
  return Array.from({ length: n }, (_, i) => `counter.top.${i}` as CounterSlotId);
}

/** True for a control the staff owns: dim it without hiding its hit box. */
export function isAutoSlot(id: CounterSlotId, opts: CounterLayoutOpts): boolean {
  if (opts.isGoldRim) return false;
  if (id === 'counter.pot') return opts.brothAuto === true;
  if (id === 'counter.basket') return opts.noodlesAuto === true;
  if (id.startsWith('counter.top.')) return opts.toppingsAuto === true;
  return false;
}

/** Automated controls show AUTO instead of their verb, at reduced brightness. */
export function slotLabel(
  id: CounterSlotId,
  fallback: string,
  opts: CounterLayoutOpts | null,
): string {
  return opts && isAutoSlot(id, opts) ? 'AUTO' : fallback;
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

/** The sim-side inputs the dock's adaptive flags depend on (no Phaser, pure). */
export type CounterOptsInput = {
  readonly manualServe: boolean;
  readonly day: {
    readonly phase: 'lull' | 'rush' | 'lastCall' | 'closed';
    readonly cats: readonly {
      id: number;
      regularIndex: number | null;
      requiredToppings?: readonly string[];
    }[];
    readonly counter: {
      readonly focusCatId: number | null;
      readonly broth: string | null;
      readonly noodleScore: number | null;
    };
    readonly stations: readonly {
      readonly staffId: number;
      readonly role: string;
      readonly pepCooldownUntilTick: number;
    }[];
    readonly events: readonly { readonly resolved: boolean }[];
  } | null;
  readonly tick: number;
};

/**
 * NN-G4.3: derive every CounterLayoutOpts flag from the live day in one place.
 * Automated stations read as AUTO unless the focused order is a gold-rim bowl;
 * `readyPepStaffId` is the first hired staff cat whose Pep cooldown is up.
 */
export function counterOptsFor(
  input: CounterOptsInput,
  goldRim: (cat: { id: number; regularIndex: number | null }, staff: boolean) => boolean,
): CounterLayoutOpts {
  const { day } = input;
  const stations = day?.stations ?? [];
  const focus = day?.cats.find((c) => c.id === day.counter.focusCatId);
  const has = (role: string): boolean => stations.some((s) => s.role === role);
  return {
    manualServe: input.manualServe,
    phase: day?.phase ?? 'lull',
    hasBroth: day?.counter.broth !== null && day?.counter.broth !== undefined,
    hasNoodles: day?.counter.noodleScore !== null && day?.counter.noodleScore !== undefined,
    toppingCount: focus?.requiredToppings?.length ?? 0,
    hasActiveEvent: day?.events.some((e) => !e.resolved) ?? false,
    brothAuto: has('broth'),
    noodlesAuto: has('noodles'),
    toppingsAuto: has('toppings'),
    isGoldRim: !!focus && goldRim(focus, stations.length > 0),
    readyPepStaffId: stations.find((s) => input.tick >= s.pepCooldownUntilTick)?.staffId ?? null,
  };
}
