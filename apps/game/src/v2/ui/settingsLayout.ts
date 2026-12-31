/** Shared pixel bounds for the settings panel, its controls and confirmation toast. */
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';
import { TOAST_W, toastMetrics } from './kit/toast';
import { measurePixelText, wrapPixelText } from './text';

export type SettingsLayout = { panel: Rect; status: Rect; toast: Rect; controls: readonly Rect[] };

export const SETTINGS_IDS = [
  'settings.mute',
  'settings.musDec',
  'settings.musInc',
  'settings.sfxDec',
  'settings.sfxInc',
  'settings.pace',
  'settings.serve',
  'settings.full',
  'settings.save',
  'settings.close',
] as const;
export type SettingsId = (typeof SETTINGS_IDS)[number];

const READOUT_W = 96;

export const SERVE_NOTICE = 'Takes effect tomorrow';

function panelSpan(vp: ViewportModel) {
  const availW = vp.uiW - vp.uiSafe.left - vp.uiSafe.right;
  const w = Math.min(340, availW, Math.max(168, availW - (availW < 224 ? 8 : 16)));
  return { x: vp.uiSafe.left + Math.floor((availW - w) / 2), w };
}

const sideBySide = (space: number) => space < 68;

/** Reserve the grid first, then lay out both messages in the remaining space. */
export function settingsLayout(vp: ViewportModel): SettingsLayout {
  const { hudTop } = layout(vp);
  const y = hudTop.y + hudTop.h + 4;
  const h = Math.min(240, vp.uiH - vp.uiSafe.bottom - y);
  const { x, w } = panelSpan(vp);
  const cols = h < 192 && w >= 208 ? 5 : 4;
  const gridW = cols * 40 - 8;
  const gx = x + Math.floor((w - gridW) / 2);
  const gy = y + h - 4 - (Math.ceil(SETTINGS_IDS.length / cols) * 40 - 8);
  // Short landscape: two wrapped messages share the row above the five columns.
  const beside = sideBySide(gy - y);
  const statusW = beside ? READOUT_W : w - 16;
  const status = { x: x + (beside ? 4 : 8), y: y + 4, w: statusW, h: statusW >= 183 ? 16 : 26 };
  const toast = settingsToastRect(vp, y, gy, status.y + status.h);
  return {
    panel: { x, y, w, h },
    status,
    toast,
    controls: SETTINGS_IDS.map((_, i) => ({
      x: gx + (i % cols) * 40,
      y: gy + Math.floor(i / cols) * 40,
      w: 32,
      h: 32,
    })),
  };
}

/** Format the Settings status line so long readouts wrap cleanly inside narrow panels. */
export function formatSettingsStatus(raw: string, maxW: number): string {
  if (measurePixelText(raw, 7).w <= maxW) return raw;
  const split = /^(MUS \d+ SFX \d+) (.+)$/.exec(raw);
  if (
    split &&
    measurePixelText(split[1]!, 7).w <= maxW &&
    measurePixelText(split[2]!, 7).w <= maxW
  ) {
    return `${split[1]!}\n${split[2]!}`;
  }
  return wrapPixelText(raw, maxW, 7);
}

/** Reflow the whole confirmation, including the extra line on short screens. */
export function settingsToastRect(
  vp: ViewportModel,
  panelY: number,
  gridTopY?: number,
  statusBottomY?: number,
): Rect {
  const panel = panelSpan(vp);
  const beside = gridTopY !== undefined && sideBySide(gridTopY - panelY);
  const w = Math.min(TOAST_W, beside ? panel.w - READOUT_W - 12 : panel.w - 8);
  return {
    x: beside ? panel.x + panel.w - 4 - w : panel.x + Math.floor((panel.w - w) / 2),
    y: beside ? panelY + 4 : (statusBottomY ?? panelY + 42) + 2,
    w,
    h: toastMetrics(SERVE_NOTICE, w).h,
  };
}
