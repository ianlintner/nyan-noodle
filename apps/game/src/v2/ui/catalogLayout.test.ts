import { describe, expect, it, vi } from 'vitest';
// MorningTray imports the Phaser kit at module scope; the geometry under test is pure.
vi.mock('phaser', () => ({ default: {} }));
import { computeViewport, type Rect, type ViewportModel } from '../boot/viewport';
import { catalogLayout, overlaps } from './catalogLayout';
import { morningSlots } from './MorningTray';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const rows: readonly [string, number, number, number][] = [
  ['phone-android', 360, 640, 3],
  ['phone-portrait', 390, 844, 3],
  ['phone-landscape', 844, 390, 3],
  ['tablet-portrait', 820, 1180, 2],
  ['desktop-1366', 1366, 768, 1],
  ['desktop-1920', 1920, 1080, 1],
  ['desktop-2560', 2560, 1440, 1],
];
const vpFor = (w: number, h: number, dpr: number): ViewportModel =>
  computeViewport(w, h, dpr, NO_INSETS);
/** HudOverlay.ts:83-94: status/coins/stars/dayClock/heat span x+4..x+172, y..y+32. */
import { layout } from './layout/table';
const hud = (vp: ViewportModel): Rect => ({ ...layout(vp).hudTop, w: 172 });

describe('catalog layout (NN-G4.4)', () => {
  for (const [label, w, h, dpr] of rows) {
    it(`${label}: exact sheet/target bounds and zero HUD chip overlap`, () => {
      const vp = vpFor(w, h, dpr);
      const l = catalogLayout(vp, hud(vp));
      const availW = Math.min(vp.uiFrameW, vp.uiW - vp.uiSafe.left - vp.uiSafe.right);
      const topBound = hud(vp).y + hud(vp).h + 6;
      const availH = vp.uiH - vp.uiSafe.bottom - topBound - 4;
      const stacked = vp.family === 'stacked';
      expect(l.sheet.w).toBe(stacked ? Math.min(360, availW - 8) : Math.min(480, availW - 12));
      expect(l.sheet.h).toBe(stacked ? Math.min(272, availH) : Math.min(184, availH));
      // Every interactive target stays inside the sheet and is >= 32 UI px.
      for (const r of [l.close, ...l.tabs, ...l.cardCta, l.prev, l.next]) {
        expect(r.w).toBeGreaterThanOrEqual(32);
        expect(r.h).toBeGreaterThanOrEqual(32);
        expect(overlaps(r, hud(vp))).toBe(false);
      }
      expect(l.tabs).toHaveLength(4);
      expect(l.cardCta.length).toBeLessThanOrEqual(3);
      expect(overlaps(l.morningEntry, hud(vp))).toBe(false);
      expect(overlaps(l.morningEntry, l.sheet)).toBe(false);
    });
  }
  it('uses the exact stacked 208x272 and side 480x184 formulas', () => {
    const android = catalogLayout(vpFor(360, 640, 3), hud(vpFor(360, 640, 3)));
    expect(android.sheet.w).toBe(208);
    expect(android.sheet.h).toBe(272);
    const landscape = catalogLayout(vpFor(844, 390, 3), hud(vpFor(844, 390, 3)));
    expect(landscape.sheet.w).toBe(480);
    expect(landscape.sheet.h).toBe(184);
  });

  // The morning screen shows the Shop entry and three card targets at once. The
  // entry must never sit on a card (gate1-pack.spec.ts:351,377) and the cards
  // must never be pushed off screen by the entry (morningSlots drops what does
  // not fit, which no overlap test would catch).
  for (const [label, w, h, dpr] of rows) {
    it(`${label}: morning Shop entry clears all three cards by >= 8 CSS px`, () => {
      const vp = vpFor(w, h, dpr);
      const entry = catalogLayout(vp, layout(vp).hudTop).morningEntry;
      const scale = vp.uiZoom / vp.effDpr;
      const gap = (a: Rect, b: Rect): number =>
        Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);
      const slots = morningSlots(vp);
      expect(slots, `${label}: all three cards stay on screen`).toHaveLength(3);
      for (const slot of slots) {
        expect(overlaps(entry, slot), `${label}: entry overlaps card`).toBe(false);
        expect(gap(entry, slot) * scale, `${label}: entry/card gap`).toBeGreaterThanOrEqual(8);
        expect(slot.x).toBeGreaterThanOrEqual(0);
        expect(slot.x + slot.w).toBeLessThanOrEqual(vp.uiW);
        expect(slot.y + slot.h).toBeLessThanOrEqual(vp.uiH - vp.uiSafe.bottom);
      }
      // The entry is a real tap target (>= 32 UI px each way) and stays on screen.
      expect(entry.w).toBeGreaterThanOrEqual(32);
      expect(entry.h).toBeGreaterThanOrEqual(32);
      expect(entry.x).toBeGreaterThanOrEqual(0);
      expect(entry.x + entry.w).toBeLessThanOrEqual(vp.uiW);
      expect(entry.y).toBeGreaterThanOrEqual(0);
    });
  }
});

describe('catalog layout holds at every checked size, normal and large UI', () => {
  const sizes: readonly [number, number, number][] = [
    [1440, 900, 1],
    [1920, 1080, 1],
    [1280, 720, 1],
    [390, 844, 3],
    [844, 390, 3],
    [360, 640, 3],
  ];
  const gap = (a: Rect, b: Rect): number =>
    Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);
  for (const [w, h, dpr] of sizes)
    for (const largeUi of [false, true])
      it(`${w}x${h}${largeUi ? ' large' : ''}: targets are inside the sheet and apart`, () => {
        const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
        const { hudTop, gearBtn } = layout(vp);
        const l = catalogLayout(vp, hudTop);
        expect(l.sheet.x).toBeGreaterThanOrEqual(0);
        expect(l.sheet.x + l.sheet.w).toBeLessThanOrEqual(vp.uiW);
        expect(l.sheet.y).toBeGreaterThanOrEqual(hudTop.y + hudTop.h);
        expect(l.sheet.y + l.sheet.h).toBeLessThanOrEqual(vp.uiH);
        const targets = [l.close, ...l.tabs, ...l.cardCta, l.prev, l.next];
        for (const [i, a] of targets.entries()) {
          expect(a.w).toBeGreaterThanOrEqual(32);
          expect(a.h).toBeGreaterThanOrEqual(32);
          expect(a.x).toBeGreaterThanOrEqual(l.sheet.x);
          expect(a.y).toBeGreaterThanOrEqual(l.sheet.y);
          expect(a.x + a.w).toBeLessThanOrEqual(l.sheet.x + l.sheet.w);
          expect(a.y + a.h).toBeLessThanOrEqual(l.sheet.y + l.sheet.h);
          for (const b of targets.slice(i + 1)) expect(gap(a, b)).toBeGreaterThanOrEqual(6);
        }
        expect(l.morningEntry.x + l.morningEntry.w).toBeLessThanOrEqual(vp.uiW);
        expect(gap(l.morningEntry, gearBtn)).toBeGreaterThanOrEqual(6);
        const slots = morningSlots(vp);
        expect(slots, 'all three morning cards').toHaveLength(3);
        for (const slot of slots) expect(gap(l.morningEntry, slot)).toBeGreaterThanOrEqual(4);
      });
});
