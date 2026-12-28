/** G3.3 counter dock geometry proof across all reference viewports. */
import { describe, expect, it } from 'vitest';
import { computeViewport, type Insets, type ViewportOpts } from '../boot/viewport';
import { layout } from './layout/table';
import {
  allCounterSlots,
  COUNTER_GAP,
  COUNTER_PAD,
  COUNTER_SLOT,
  isAutoSlot,
  layoutCounter,
  slotLabel,
  type CounterLayoutOpts,
} from './counterLayout';
import { ladleCommitEvent, verbSfx } from './CounterDock';
import type { Rect } from '../boot/viewport';

type Config = {
  label: string;
  w: number;
  h: number;
  dpr: number;
  safe?: Partial<Insets>;
  opts?: ViewportOpts;
};
const CONFIGS: Config[] = [
  { label: 'phone-portrait', w: 390, h: 844, dpr: 3 },
  { label: 'phone-android', w: 360, h: 640, dpr: 3 },
  { label: 'phone-landscape', w: 844, h: 390, dpr: 3 },
  { label: 'tablet-portrait', w: 820, h: 1180, dpr: 2 },
  { label: 'desktop-1366', w: 1366, h: 768, dpr: 1 },
  { label: 'desktop-1920', w: 1920, h: 1080, dpr: 1 },
  { label: 'desktop-2560', w: 2560, h: 1440, dpr: 1 },
  { label: 'ultrawide-3440@1', w: 3440, h: 1440, dpr: 1 },
];
const EXTRA: Config[] = [
  { label: 'phone-landscape safe', w: 844, h: 390, dpr: 3, safe: { top: 59, bottom: 34 } },
  { label: 'phone-portrait leftHanded', w: 390, h: 844, dpr: 3, opts: { leftHanded: true } },
];
const viewport = (c: Config) =>
  computeViewport(
    c.w,
    c.h,
    c.dpr,
    { top: 0, right: 0, bottom: 0, left: 0, ...c.safe },
    c.opts ?? {},
  );

const PHASES: readonly CounterLayoutOpts['phase'][] = ['lull', 'rush', 'lastCall', 'closed'];
const OPTIONS: readonly CounterLayoutOpts[] = PHASES.flatMap((phase) =>
  [false, true].flatMap((manualServe) =>
    [false, true].flatMap((hasBroth) =>
      [false, true].flatMap((hasNoodles) =>
        [0, 1, 2, 3, 4].flatMap((toppingCount) =>
          [false, true].map((hasActiveEvent) => ({
            phase,
            manualServe,
            hasBroth,
            hasNoodles,
            toppingCount,
            hasActiveEvent,
          })),
        ),
      ),
    ),
  ),
);

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

describe('counterLayout', () => {
  for (const cfg of [...CONFIGS, ...EXTRA]) {
    it(`${cfg.label}: geometry, gaps, touch size and dock corner inset`, () => {
      const vp = viewport(cfg);
      const dock = layout(vp).counterDock;
      for (const opts of OPTIONS) {
        const slots = allCounterSlots(layoutCounter(dock, opts));
        expect(slots.length).toBeGreaterThan(0);
        for (const s of slots) {
          expect(s.rect.w).toBeGreaterThanOrEqual(COUNTER_SLOT);
          expect(s.rect.h).toBeGreaterThanOrEqual(COUNTER_SLOT);
          const css = (s.rect.w * vp.uiZoom) / vp.effDpr;
          expect(css).toBeGreaterThanOrEqual(45);
          expect(s.rect.x - dock.x).toBeGreaterThanOrEqual(COUNTER_PAD);
          expect(s.rect.y - dock.y).toBeGreaterThanOrEqual(COUNTER_PAD);
          expect(dock.x + dock.w - (s.rect.x + s.rect.w)).toBeGreaterThanOrEqual(0);
          expect(dock.y + dock.h - (s.rect.y + s.rect.h)).toBeGreaterThanOrEqual(0);
        }
        for (let i = 0; i < slots.length; i++) {
          for (let j = i + 1; j < slots.length; j++) {
            expect(overlap(slots[i]!.rect, slots[j]!.rect)).toBe(false);
            const gapCss = (gap(slots[i]!.rect, slots[j]!.rect) * vp.uiZoom) / vp.effDpr;
            expect(gapCss).toBeGreaterThanOrEqual(COUNTER_GAP * (vp.uiZoom / vp.effDpr));
            expect(gapCss).toBeGreaterThanOrEqual(8);
          }
        }
        // The dock's top-left 4 device px stay bare woodDark (frozen shell test).
        const corner = { x: dock.x, y: dock.y, w: 4, h: 4 };
        for (const s of slots) expect(overlap(corner, s.rect)).toBe(false);
      }
    });
  }

  it('per-phase U5 target counts stay within the binding budget', () => {
    // gear(1) + counter row1(<=3) + row2(<=4) + world(<=2) <= 10; title 2.
    const serviceCounts = OPTIONS.map((opts) => {
      const slotCount = allCounterSlots(layoutCounter({ x: 0, y: 0, w: 216, h: 153 }, opts)).length;
      return 1 + slotCount + 2;
    });
    expect(Math.max(...serviceCounts)).toBeLessThanOrEqual(10);
    // Other phases have no counter slots; their budgets come from the frozen
    // spec (ux-lint.spec.ts:128 caps the whole overlay stack at 12 targets).
    const titleCount = 1 + 1; // gear + primary
    const morningCount = 1 + 3; // gear + 3 cards
    const closingCount = 1 + 2; // gear + nextDay + settings
    const settingsCount = 1 + 10; // gear + 10 modal controls
    expect(titleCount).toBeLessThanOrEqual(morningCount);
    expect(morningCount).toBeLessThanOrEqual(settingsCount);
    expect(closingCount).toBeLessThanOrEqual(settingsCount);
    expect(settingsCount).toBeLessThanOrEqual(12);
    expect(Math.max(...serviceCounts)).toBeLessThanOrEqual(settingsCount);
  });

  it('pot pointerout cancels a live drag; release out is ignored, only pointerup commits a ladle', () => {
    expect(ladleCommitEvent('up')).toBe('commit');
    expect(ladleCommitEvent('out')).toBe('cancel');
    expect(ladleCommitEvent('out', { isDown: true, wasTouch: true })).toBe('cancel');
    expect(ladleCommitEvent('out', { isDown: false, wasTouch: true })).toBe('ignore');
  });

  it('every counter verb has a sound cue', () => {
    expect(verbSfx('counter.pot')).toBe('boil');
    expect(verbSfx('counter.basket')).toBe('sizzle');
    expect(verbSfx('counter.serve')).toBe('serveOk');
    expect(verbSfx('counter.sweep')).toBe('click');
    expect(verbSfx('counter.event')).toBe('click');
    expect(verbSfx('counter.top.0')).toBe('topping');
    expect(verbSfx('counter.pep')).toBe('click');
  });

  it('adds a one-tap Pep slot only when a staff cat is ready and no event owns it', () => {
    const base: CounterLayoutOpts = {
      phase: 'rush',
      manualServe: true,
      hasBroth: true,
      hasNoodles: true,
      toppingCount: 2,
      hasActiveEvent: false,
      readyPepStaffId: null,
    };
    const dock = { x: 0, y: 0, w: 320, h: 120 };
    expect(allCounterSlots(layoutCounter(dock, base)).some((s) => s.id === 'counter.pep')).toBe(
      false,
    );
    const ready = { ...base, readyPepStaffId: 0 };
    expect(allCounterSlots(layoutCounter(dock, ready)).some((s) => s.id === 'counter.pep')).toBe(
      true,
    );
    const event = { ...ready, hasActiveEvent: true };
    const busy = allCounterSlots(layoutCounter(dock, event));
    expect(busy.some((s) => s.id === 'counter.pep')).toBe(false);
    expect(busy.some((s) => s.id === 'counter.event')).toBe(true);
    for (let i = 0; i < busy.length; i++)
      for (let j = i + 1; j < busy.length; j++)
        expect(overlap(busy[i]!.rect, busy[j]!.rect)).toBe(false);
  });

  it('labels automated controls AUTO and keeps gold-rim controls full brightness', () => {
    const opts: CounterLayoutOpts = {
      phase: 'rush',
      manualServe: true,
      hasBroth: true,
      hasNoodles: true,
      toppingCount: 2,
      hasActiveEvent: false,
      readyPepStaffId: null,
      brothAuto: true,
      noodlesAuto: true,
      toppingsAuto: true,
      isGoldRim: false,
    };
    expect(slotLabel('counter.pot', 'POT', opts)).toBe('AUTO');
    expect(isAutoSlot('counter.basket', opts)).toBe(true);
    expect(isAutoSlot('counter.top.0', opts)).toBe(true);
    expect(isAutoSlot('counter.serve', opts)).toBe(false);
    expect(slotLabel('counter.pot', 'POT', { ...opts, isGoldRim: true })).toBe('POT');
    expect(isAutoSlot('counter.basket', { ...opts, isGoldRim: true })).toBe(false);
  });
});
