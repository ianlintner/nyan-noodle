/**
 * G1.3 two-family UI layout. Pure integer UI-px geometry, no Phaser import.
 * Mirroring already happened in computeViewport: this module never flips sides.
 */
import type { Rect, ViewportModel } from '../../boot/viewport';

export type SlotId = 'hudTop' | 'counterDock' | 'gearBtn' | 'primaryBtn' | 'statusPill';
export type SlotDef = {
  readonly anchor: 'top-left' | 'top-right' | 'bottom-center' | 'center';
  readonly offset: { readonly x: number; readonly y: number };
  readonly size: { readonly w: number; readonly h: number };
  readonly safe: boolean;
};

/** Static slot descriptors (anchors, offsets, sizes) for the interface kit. */
export const SLOT_DEFS: Record<SlotId, SlotDef> = {
  hudTop: {
    anchor: 'top-left',
    offset: { x: 0, y: 0 },
    size: { w: 36, h: 36 },
    safe: true,
  },
  statusPill: {
    anchor: 'top-left',
    offset: { x: 8, y: 4 },
    size: { w: 96, h: 28 },
    safe: true,
  },
  gearBtn: {
    anchor: 'top-right',
    offset: { x: -40, y: 2 },
    size: { w: 32, h: 32 },
    safe: true,
  },
  counterDock: {
    anchor: 'bottom-center',
    offset: { x: 0, y: 0 },
    size: { w: 240, h: 240 },
    safe: true,
  },
  primaryBtn: {
    anchor: 'center',
    offset: { x: 0, y: 0 },
    size: { w: 140, h: 36 },
    safe: true,
  },
};

/** Compute every slot in integer UI px from a viewport model. */
export function layout(vp: ViewportModel): Record<SlotId, Rect> {
  const left = Math.max(vp.uiFrameX, vp.uiSafe.left);
  const right = Math.min(vp.uiFrameX + vp.uiFrameW, vp.uiW - vp.uiSafe.right);
  const hudTop: Rect = {
    x: left,
    y: vp.uiSafe.top,
    w: Math.max(1, right - left),
    h: 36,
  };
  const statusPill: Rect = { x: hudTop.x + 8, y: hudTop.y + 4, w: 96, h: 28 };
  // Keep a full 32-unit target; on 320 CSS px with Large UI the row is only 160 units.
  const gearPad = hudTop.w >= 216 ? 8 : Math.min(4, Math.max(0, hudTop.w - 160));
  const gearBtn: Rect = { x: hudTop.x + hudTop.w - 32 - gearPad, y: hudTop.y + 2, w: 32, h: 32 };
  const cx = Math.max(vp.uiSafe.left, Math.floor(vp.counter.x / vp.uiZoom));
  const cy = Math.max(hudTop.y + hudTop.h, Math.floor(vp.counter.y / vp.uiZoom));
  const counterDock: Rect = {
    x: cx,
    y: cy,
    w: Math.max(1, Math.min(Math.floor(vp.counter.w / vp.uiZoom), vp.uiW - vp.uiSafe.right - cx)),
    h: Math.max(1, Math.min(Math.floor(vp.counter.h / vp.uiZoom), vp.uiH - vp.uiSafe.bottom - cy)),
  };
  const primaryBtn: Rect = {
    x: counterDock.x + Math.floor((counterDock.w - 140) / 2),
    y: counterDock.y + Math.floor((counterDock.h - 36) / 2),
    w: 140,
    h: 36,
  };
  return { hudTop, statusPill, gearBtn, counterDock, primaryBtn };
}

/** Inline Shop only when the five HUD pills still have their full 128-unit strip. */
export function inlineShop(vp: ViewportModel): Rect | null {
  const { hudTop, gearBtn } = layout(vp);
  const w = Math.min(54, gearBtn.x - hudTop.x - 128 - 6);
  return vp.family === 'side' && w >= 44 ? { x: gearBtn.x - w - 6, y: gearBtn.y, w, h: 32 } : null;
}
