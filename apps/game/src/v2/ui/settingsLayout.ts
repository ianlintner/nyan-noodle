/** Shared pixel bounds for the settings panel, its controls and confirmation toast. */
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';
import { TOAST_H, TOAST_W } from './kit/toast';
import { measurePixelText, wrapPixelText } from './text';

export type SettingsLayout = { panel: Rect; status: Rect; controls: readonly Rect[] };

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

/** Cols = 5 on short viewports, 4 otherwise; 8 UI px gaps. */
export function settingsLayout(vp: ViewportModel): SettingsLayout {
  const r = layout(vp);
  const availW = vp.uiW - vp.uiSafe.left - vp.uiSafe.right;
  const fullAvailH = vp.uiH - vp.uiSafe.bottom - (r.hudTop.y + r.hudTop.h + 8);
  const topGap = fullAvailH < 144 ? 4 : 8;
  const y = r.hudTop.y + r.hudTop.h + topGap;
  const availH = vp.uiH - vp.uiSafe.bottom - y;
  const margin = availW < 216 ? 8 : 16;
  const w = Math.min(340, availW, Math.max(168, availW - margin));
  const h = Math.min(240, Math.max(125, availH));
  const x = vp.uiSafe.left + Math.floor((availW - w) / 2);
  const cols = h < 192 && w >= 5 * 32 + 4 * 8 + 16 ? 5 : 4;
  const gridW = cols * 32 + (cols - 1) * 8;
  const gx = x + Math.floor((w - gridW) / 2);
  const gy =
    y +
    h -
    8 -
    (Math.ceil(SETTINGS_IDS.length / cols) * 32 + (Math.ceil(SETTINGS_IDS.length / cols) - 1) * 8);
  const statusH = h <= 160 && w >= 220 ? 16 : 32;
  const statusY = statusH < 32 ? y + 6 : y + 8;
  return {
    panel: { x, y, w, h },
    status: { x: x + 8, y: statusY, w: w - 16, h: statusH },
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

/** Framed bounds for the Settings confirmation toast, clamped to narrow and short phones. */
export function settingsToastRect(
  vp: ViewportModel,
  panelY: number,
  gridTopY?: number,
  statusBottomY?: number,
): Rect {
  const availW = vp.uiW - vp.uiSafe.left - vp.uiSafe.right;
  const w = Math.min(TOAST_W, Math.max(120, availW - 8));
  const minY = statusBottomY !== undefined ? statusBottomY + 2 : panelY + 44;
  const y =
    gridTopY !== undefined
      ? Math.min(panelY + 44, Math.max(minY, gridTopY - TOAST_H - 4))
      : panelY + 44;
  return {
    x: vp.uiSafe.left + Math.floor((availW - w) / 2),
    y,
    w,
    h: TOAST_H,
  };
}
