/**
 * G3.4 closing coaster. Reads the settled DayReport from save.state.lastReport
 * and offers Next Day / Settings at the bottom of a centred modal.
 */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';
import { SLICE_SKINS, makeSlice } from './kit/nineSlice';
import { createPrimaryButton, createToolButton } from './kit/buttons';
import { createFitButton } from './fitButton';
import { createStamp, type StampHandle } from './kit/stamp';
import { registerTarget, setTargetBounds, setTargetVisible, unregisterTarget } from './hit';
import { attachTap } from './gesture';
import { createPixelText, setPixelTextPosition, destroyPixelText } from './text';
import { setTextVisible } from './audit';
import type { DayReport } from '@nyan-noodle/sim';
import type { LiveBridge } from '../meta/liveBridge';

export type CoasterLayout = { panel: Rect; stamp: Rect; next: Rect; catalog: Rect; settings: Rect };

/** Panel centred below the HUD; action row remains inside 200x220 and 320x125. */
export function coasterLayout(vp: ViewportModel): CoasterLayout {
  const r = layout(vp);
  const availW = vp.uiW - vp.uiSafe.left - vp.uiSafe.right;
  const availH = vp.uiH - vp.uiSafe.bottom - (r.hudTop.y + r.hudTop.h + 8);
  const w = Math.min(320, availW, Math.max(200, availW - 16));
  const h = Math.min(220, Math.max(125, availH));
  const x = Math.floor((vp.uiW - w) / 2);
  const y = r.hudTop.y + r.hudTop.h + 8;
  const rowY = y + h - 42;
  // A very narrow phone (large UI) cannot take the full row: Shop gives up the difference.
  const shopW = availW < 192 ? 40 : 54;
  const rowW = 136 + shopW;
  const rowX = x + Math.floor((w - rowW) / 2);
  return {
    panel: { x, y, w, h },
    stamp: { x: x + w - 72, y: y + 8, w: 64, h: 30 },
    next: { x: rowX, y: rowY, w: 92, h: 32 },
    catalog: { x: rowX + 98, y: rowY, w: shopW, h: 32 },
    settings: { x: rowX + 104 + shopW, y: rowY, w: 32, h: 32 },
  };
}

/** Spacing of the report lines: they close up so the last one stays above the buttons. */
export const reportStep = (panel: Rect): number => Math.min(18, Math.floor((panel.h - 66) / 6));

export const stampFor = (report: DayReport, perfects: number): string => {
  if (report.stockLeft === 0) return 'SOLD OUT';
  if (perfects >= 3) return 'PURRfect';
  return 'GOAL MET';
};

export type CoasterModalHandle = {
  setVisible(v: boolean): void;
  sync(vp: ViewportModel, report: DayReport | null, perfects: number): void;
  destroy(): void;
};

const FIELDS = [
  'customersServed',
  'revenue',
  'tips',
  'profit',
  'reputation',
  'stockLeft',
  'perfectBowls',
] as const;

/** Human-readable names on the coaster (ids stay stable for the audit hook). */
export const REPORT_LABELS: Readonly<Record<(typeof FIELDS)[number], string>> = {
  customersServed: 'SERVED',
  revenue: 'SALES',
  tips: 'TIPS',
  profit: 'PROFIT',
  reputation: 'STARS',
  stockLeft: 'STOCK',
  perfectBowls: 'PERFECT',
};

export function createCoasterModal(
  scene: Phaser.Scene,
  bridge: LiveBridge,
  onSettings: () => void,
  onCatalog: () => void,
): CoasterModalHandle {
  const vp = scene.registry.get('v2Viewport') as ViewportModel;
  const at = coasterLayout(vp);
  const panel = makeSlice(scene, SLICE_SKINS.modal_frame, at.panel.w, at.panel.h);
  panel.setPosition(at.panel.x, at.panel.y);
  let stampLabel = 'GOAL MET';
  let stamp: StampHandle = createStamp(scene, {
    id: 'closing.stamp',
    x: at.stamp.x,
    y: at.stamp.y,
    label: stampLabel,
  });
  const texts = FIELDS.map((field, i) =>
    createPixelText(scene, {
      id: `closing.${field}`,
      x: at.panel.x + 12,
      y: at.panel.y + 16 + i * reportStep(at.panel),
      text: `${REPORT_LABELS[field]}: 0`,
      role: 'body',
      color: 'ink',
      parentRect: at.panel,
    }),
  );
  const next = createPrimaryButton(scene, {
    id: 'closing.nextDay',
    x: at.next.x,
    y: at.next.y,
    uiW: 92,
    uiH: 32,
    label: 'Next Day',
    zone: 'counter',
    group: 'closing',
    onClick: () => bridge.nextDay(),
  });
  // Frozen world.spec taps 'counter.primary' after closing, so the coaster's
  // Next Day action keeps that legacy id as an alias for the closing phase.
  const alias = scene.add.zone(at.next.x, at.next.y, 92, 32).setOrigin(0, 0);
  registerTarget(scene, alias, {
    id: 'counter.primary',
    group: 'closing',
    zone: 'counter',
    uiW: 92,
    uiH: 32,
    words: 1,
  });
  const detachAlias = attachTap(alias, () => bridge.nextDay());
  const catalog = createFitButton(scene, {
    id: 'closing.catalog',
    label: 'Shop',
    zone: 'counter',
    group: 'closing',
    onClick: onCatalog,
  });
  catalog.fit(at.catalog);
  const settings = createToolButton(scene, {
    id: 'closing.settings',
    x: at.settings.x,
    y: at.settings.y,
    iconKey: 'icon/gear',
    zone: 'counter',
    group: 'closing',
    onClick: onSettings,
  });
  let visible = false;
  const setVisible = (v: boolean): void => {
    visible = v;
    panel.setVisible(v);
    stamp.setVisible(v);
    for (let i = 0; i < texts.length; i++) {
      texts[i]!.setVisible(v);
      setTextVisible(`closing.${FIELDS[i]}`, v);
    }
    next.setVisible(v);
    catalog.setVisible(v);
    settings.setVisible(v);
    alias.setVisible(v);
    setTargetVisible('counter.primary', v);
  };
  setVisible(false);

  return {
    setVisible,
    sync(nextVp, report, perfects) {
      const r = coasterLayout(nextVp);
      panel.setPosition(r.panel.x, r.panel.y);
      panel.setDisplaySize(r.panel.w, r.panel.h);
      const label = report ? stampFor(report, perfects) : 'GOAL MET';
      if (label !== stampLabel) {
        stamp.destroy();
        stampLabel = label;
        stamp = createStamp(scene, {
          id: 'closing.stamp',
          x: r.stamp.x,
          y: r.stamp.y,
          label,
        });
        stamp.setVisible(visible);
      } else {
        stamp.setPosition(r.stamp.x, r.stamp.y);
      }
      next.setPosition(r.next.x, r.next.y);
      catalog.fit(r.catalog);
      settings.setPosition(r.settings.x, r.settings.y);
      alias.setPosition(r.next.x, r.next.y);
      setTargetBounds('counter.primary', r.next);
      for (let i = 0; i < FIELDS.length; i++) {
        const field = FIELDS[i]!;
        const value = report ? report[field] : 0;
        setPixelTextPosition(
          texts[i]!,
          `closing.${field}`,
          r.panel.x + 12,
          r.panel.y + 16 + i * reportStep(r.panel),
          r.panel,
          `${REPORT_LABELS[field]}: ${value}`,
          7,
        );
      }
    },
    destroy() {
      panel.destroy();
      stamp.destroy();
      for (let i = 0; i < FIELDS.length; i++) destroyPixelText(`closing.${FIELDS[i]}`, texts[i]!);
      next.destroy();
      catalog.destroy();
      settings.destroy();
      detachAlias();
      unregisterTarget('counter.primary');
      alias.destroy();
    },
  };
}
