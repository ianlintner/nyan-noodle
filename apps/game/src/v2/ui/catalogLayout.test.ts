import { describe, expect, it } from 'vitest';
import { computeViewport, type Rect, type ViewportModel } from '../boot/viewport';
import { catalogLayout, overlaps } from './catalogLayout';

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
});
