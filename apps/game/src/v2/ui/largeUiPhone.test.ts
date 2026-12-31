import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { computeViewport, NO_INSETS, type Rect } from '../boot/viewport';
import { titleLayout } from './TitleOverlay';
import { hudLayout } from './HudOverlay';
import { arcFitRadius, arcOuterRadius } from './kit/progressArc';
import { morningSlots, morningTitleCap, LABELS } from './MorningTray';
import { cardPadX } from './kit/card';
import { catalogLayout, overlaps } from './catalogLayout';
import { catalogToastAt } from './CatalogSheet';
import { formatSettingsStatus, settingsLayout, settingsToastRect } from './settingsLayout';
import { toastMetrics } from './kit/toast';
import { measurePixelText, wrapPixelText } from './text';

const VIEWPORTS: readonly (readonly [string, number, number, number])[] = [
  ['360x640', 360, 640, 3],
  ['390x844', 390, 844, 3],
  ['640x360', 640, 360, 3],
  ['844x390', 844, 390, 3],
  ['820x1180', 820, 1180, 2],
  ['1366x768', 1366, 768, 1],
  ['1920x1080', 1920, 1080, 1],
];

const inside = (r: Rect, bounds: Rect): boolean =>
  r.x >= bounds.x &&
  r.y >= bounds.y &&
  r.x + r.w <= bounds.x + bounds.w &&
  r.y + r.h <= bounds.y + bounds.h;

const edgeGap = (a: Rect, b: Rect): number =>
  Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);

describe('Large UI responsive phone layout (t_185a8b87)', () => {
  for (const largeUi of [false, true]) {
    describe(largeUi ? 'largeUi=true' : 'largeUi=false', () => {
      for (const [label, w, h, dpr] of VIEWPORTS) {
        it(`${label}: HUD pills, gauges, and gear stay inside hudTop with zero overlap`, () => {
          const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
          const hl = hudLayout(vp);
          const chips = [hl.status, hl.coins, hl.stars, hl.day, hl.heat, hl.gear];
          for (const c of chips) {
            expect(inside(c, hl.hudTop)).toBe(true);
          }
          for (let i = 0; i < chips.length; i++) {
            for (const other of chips.slice(i + 1)) {
              expect(overlaps(chips[i]!, other)).toBe(false);
            }
          }
          expect(hl.heat.x + hl.heat.w).toBeLessThan(hl.gear.x);

          // Longest tier/day/coins/stars copy stays inside its pill with border clearance.
          for (const tier of ['Cart', 'Stall', 'Shop', 'Bar', 'Hall']) {
            expect(hl.textPadX + measurePixelText(tier, 7).w).toBeLessThanOrEqual(hl.status.w - 2);
          }
          expect(hl.textPadX + measurePixelText('D99', 7).w).toBeLessThanOrEqual(hl.status.w - 2);
          expect(hl.textPadX + measurePixelText('98765', 7).w).toBeLessThanOrEqual(hl.coins.w - 2);
          expect(hl.textPadX + measurePixelText('5.0', 7).w).toBeLessThanOrEqual(hl.stars.w - 2);

          // Day ring stroke and heat notches stay inside their gauge pills.
          const outer = arcOuterRadius(arcFitRadius(hl.arc.size));
          const cx = hl.arc.x + hl.arc.size / 2;
          const cy = hl.arc.y + hl.arc.size / 2;
          expect(cx - outer).toBeGreaterThan(hl.day.x);
          expect(cx + outer).toBeLessThan(hl.day.x + hl.day.w);
          expect(cy - outer).toBeGreaterThan(hl.day.y);
          expect(cy + outer).toBeLessThan(hl.day.y + hl.day.h);
          expect(hl.heatBar.x).toBeGreaterThan(hl.heat.x);
          expect(hl.heatBar.x + hl.heatBar.w).toBeLessThan(hl.heat.x + hl.heat.w);
        });

        it(`${label}: morning cards and Shop button stay on-screen with clean gaps`, () => {
          const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
          const screen: Rect = { x: 0, y: 0, w: vp.uiW, h: vp.uiH };
          const scale = vp.uiZoom / vp.effDpr;
          const hl = hudLayout(vp);
          const slots = morningSlots(vp);
          const entry = catalogLayout(vp, hl.hudTop).morningEntry;

          expect(slots).toHaveLength(3);
          const targets = [...slots, entry, hl.gear];
          for (const r of targets) {
            expect(inside(r, screen)).toBe(true);
            expect(r.w).toBeGreaterThanOrEqual(32);
            expect(r.h).toBeGreaterThanOrEqual(32);
          }
          for (let i = 0; i < targets.length; i++) {
            for (const other of targets.slice(i + 1)) {
              expect(overlaps(targets[i]!, other)).toBe(false);
              expect(edgeGap(targets[i]!, other) * scale).toBeGreaterThanOrEqual(8 - 0.01);
            }
          }
          for (const slot of slots) {
            const pad = cardPadX(slot.w);
            const cap = morningTitleCap(slot.w);
            for (const { title, body } of Object.values(LABELS)) {
              expect(measurePixelText(title, cap).w).toBeLessThanOrEqual(slot.w - pad * 2);
              expect(measurePixelText(body, 7).w).toBeLessThanOrEqual(slot.w - pad * 2);
            }
          }
        });

        it(`${label}: Settings panel, wrapped readout, controls, and toast stay framed`, () => {
          const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
          const screen: Rect = { x: 0, y: 0, w: vp.uiW, h: vp.uiH };
          const s = settingsLayout(vp);
          expect(inside(s.panel, screen)).toBe(true);
          expect(inside(s.status, s.panel)).toBe(true);
          for (const c of s.controls) {
            expect(inside(c, s.panel)).toBe(true);
            expect(c.w).toBe(32);
            expect(c.h).toBe(32);
            expect(overlaps(c, s.status)).toBe(false);
          }
          for (let i = 0; i < s.controls.length; i++) {
            for (const other of s.controls.slice(i + 1)) {
              expect(edgeGap(s.controls[i]!, other)).toBeGreaterThanOrEqual(8);
            }
          }

          const longest = 'MUS 100 SFX 100 1.5x AUTO MUTE';
          const formatted = formatSettingsStatus(longest, s.status.w - 4);
          expect(formatted.startsWith('MUS ')).toBe(true);
          expect(formatted.replace(/\n/g, ' ')).toBe(longest);
          const box = measurePixelText(formatted, 7);
          expect(box.w).toBeLessThanOrEqual(s.status.w - 4);
          expect(box.h).toBeLessThanOrEqual(s.status.h - 4);

          const toast = settingsToastRect(vp, s.panel.y, s.controls[0]!.y, s.status.y + s.status.h);
          const tm = toastMetrics('Takes effect tomorrow', toast.w);
          const toastRect: Rect = { x: toast.x, y: toast.y, w: tm.w, h: tm.h };
          expect(inside(toastRect, screen)).toBe(true);
          expect(overlaps(toastRect, s.status)).toBe(false);
          for (const c of s.controls) {
            expect(overlaps(toastRect, c)).toBe(false);
          }
          const tbox = measurePixelText(tm.text, 7);
          expect(tm.textX + tbox.w).toBeLessThanOrEqual(tm.w - 4);
          expect(tm.textY + tbox.h).toBeLessThanOrEqual(tm.h);
        });

        it(`${label}: Grand Ramen Hall tier-up toast fits W-to-! cleanly on screen`, () => {
          const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
          const screen: Rect = { x: 0, y: 0, w: vp.uiW, h: vp.uiH };
          const body = 'Welcome to Grand Ramen Hall!';
          const at = catalogToastAt(vp, body);
          const tm = toastMetrics(body, at.w);
          expect(inside({ x: at.x, y: at.y, w: tm.w, h: tm.h }, screen)).toBe(true);
          expect(tm.text.replace(/\n/g, ' ')).toBe(body);
          const box = measurePixelText(tm.text, 7);
          expect(tm.textX + box.w).toBeLessThanOrEqual(tm.w - 4);
          expect(tm.textY + box.h).toBeLessThanOrEqual(tm.h);
        });
      }
    });
  }

  // Short phones have too little room for two 120-pixel rows. A filtered-out
  // third slot would make per-card containment tests pass vacuously.
  for (const [w, h, dpr] of [
    [320, 480, 3],
    [320, 568, 2],
    [360, 568, 3],
  ] as const) {
    for (const largeUi of [false, true]) {
      const label = `${w}x${h} large=${largeUi}`;
      const vp = computeViewport(w, h, dpr, NO_INSETS, { largeUi });
      const hl = hudLayout(vp);
      it(`${label}: every gauge clears the gear even on a 160-unit canvas`, () => {
        const row = [hl.status, hl.coins, hl.stars, hl.day, hl.heat, hl.gear];
        for (const r of row) {
          expect(inside(r, hl.hudTop)).toBe(true);
          // Nine-slice art has eight units of fixed border on each side.
          expect(r.w).toBeGreaterThanOrEqual(16);
        }
        for (let i = 1; i < row.length; i++) {
          expect(edgeGap(row[i - 1]!, row[i]!)).toBeGreaterThanOrEqual(1);
        }
        for (const [box, value] of [
          [hl.status, 'Stall'],
          [hl.coins, '98765'],
          [hl.stars, '5.0'],
        ] as const) {
          expect(hl.textPadX + measurePixelText(value, 7).w).toBeLessThanOrEqual(box.w - 2);
        }
        expect(hl.gear.w).toBeGreaterThanOrEqual(32);
        expect(hl.heatBar.w).toBeGreaterThanOrEqual(8);
        expect(hl.arc.size).toBeGreaterThanOrEqual(14);
      });
      it(`${label}: all three specials and Shop fit, including the lower row`, () => {
        const slots = morningSlots(vp);
        const entry = catalogLayout(vp, hl.hudTop).morningEntry;
        expect(slots).toHaveLength(3);
        const screen = { x: 0, y: 0, w: vp.uiW, h: vp.uiH };
        const targets = [...slots, entry, hl.gear];
        for (const [index, rect] of targets.entries()) {
          expect(inside(rect, screen)).toBe(true);
          expect(Math.min(rect.w, rect.h)).toBeGreaterThanOrEqual(32);
          for (const other of targets.slice(index + 1)) {
            expect((edgeGap(rect, other) * vp.uiZoom) / vp.effDpr).toBeGreaterThanOrEqual(8);
          }
        }
        for (const slot of slots) {
          expect(slot.h).toBeGreaterThanOrEqual(88);
          expect(slot.w).toBeGreaterThanOrEqual(72);
        }
      });
    }
  }

  it('wrapPixelText preserves single-line strings when they fit and wraps long ones cleanly', () => {
    expect(wrapPixelText('Takes effect tomorrow', 156, 7)).toBe('Takes effect tomorrow');
    const wrapped = wrapPixelText('Welcome to Grand Ramen Hall!', 156, 7);
    expect(wrapped).toContain('\n');
    expect(wrapped.replace(/\n/g, ' ')).toBe('Welcome to Grand Ramen Hall!');
    expect(measurePixelText(wrapped, 7).w).toBeLessThanOrEqual(156);
  });
});

const pockets = [
  [320, 568, 2.4, {}],
  [360, 640, 1, {}],
  [320, 480, 1, {}],
  [320, 480, 3, { top: 20 }],
  [320, 640, 3, {}],
  [480, 320, 3, {}],
  [480, 320, 3, { left: 59, right: 59, bottom: 21 }],
  [780, 320, 3, {}],
  [640, 360, 3, { left: 59, right: 59, bottom: 21 }],
  [640, 360, 1, {}],
  [640, 360, 1, { left: 59, right: 59, bottom: 21 }],
  [640, 360, 3, { left: 59, right: 0, bottom: 21 }],
] as const;

for (const [w, h, dpr, insets] of pockets) {
  const vp = computeViewport(w, h, dpr, { ...NO_INSETS, ...insets }, { largeUi: true });
  const { left, right, top, bottom } = vp.uiSafe;
  const safe = { x: left, y: top, w: vp.uiW - left - right, h: vp.uiH - top - bottom };
  const hud = hudLayout(vp);
  const sheet = catalogLayout(vp, hud.hudTop);
  const label = `${w}x${h}@${dpr} ${JSON.stringify(insets)}`;
  const check = (boxes: readonly Rect[], parent: Rect, gap: number): void => {
    for (const [i, box] of boxes.entries()) {
      expect(inside(box, parent), `${JSON.stringify(box)} outside ${JSON.stringify(parent)}`).toBe(
        true,
      );
      for (const other of boxes.slice(i + 1)) {
        expect(
          edgeGap(box, other),
          `${JSON.stringify(box)} vs ${JSON.stringify(other)}`,
        ).toBeGreaterThanOrEqual(gap);
      }
    }
  };
  it(`${label}: title, gauges, Shop and morning slots clear safe edges`, () => {
    const { play, crest } = titleLayout(vp);
    check([play, crest], safe, 6);
    const gauges = [hud.status, hud.coins, hud.stars, hud.day, hud.heat, hud.gear];
    check(gauges, hud.hudTop, 1);
    check([...gauges, sheet.morningEntry], safe, 1);
    const slots = morningSlots(vp);
    expect((32 * vp.uiZoom) / vp.effDpr).toBeGreaterThanOrEqual(45);
    expect(slots).toHaveLength(3);
    check([...slots, sheet.morningEntry, hud.gear], safe, (8 * vp.effDpr) / vp.uiZoom);
    for (const slot of slots) {
      expect(slot.w).toBeGreaterThanOrEqual(72);
      expect(slot.h).toBeGreaterThanOrEqual(48);
    }
  });
  it(`${label}: settings fit the longest readout and confirmation together`, () => {
    const s = settingsLayout(vp);
    const toast = s.toast;
    expect(toast.h).toBe(toastMetrics('Takes effect tomorrow', toast.w).h);
    check([s.panel, hud.hudTop], safe, 0);
    check([s.status, toast, ...s.controls], safe, 1);
    check(s.controls, s.panel, 8);
    expect(s.controls).toHaveLength(10);
    const text = formatSettingsStatus('MUS 100 SFX 100 1.5x AUTO MUTE', s.status.w - 4);
    expect(measurePixelText(text, 7).h + 4).toBeLessThanOrEqual(s.status.h);
  });
  it(`${label}: catalogue status, paging, toast and controls fit`, () => {
    const message = 'Welcome to Grand Ramen Hall!';
    const toast = catalogToastAt(vp, message);
    expect(inside(toast, safe)).toBe(true);
    expect(inside(sheet.sheet, safe)).toBe(true);
    const controls = [sheet.close, ...sheet.tabs, ...sheet.cardCta, sheet.prev, sheet.next];
    check(controls, sheet.sheet, (8 * vp.effDpr) / vp.uiZoom);
    for (const c of controls) expect(Math.min(c.w, c.h)).toBeGreaterThanOrEqual(32);
    check([sheet.status, ...sheet.cards], sheet.sheet, 0);
  });
}
