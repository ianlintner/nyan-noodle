/**
 * G1.6 bottom sheet. The backdrop is an interactive NineSlice expressly
 * exempt from hit.ts/audit.ts (it would collide with the Close target); the
 * gallery attaches attachSwipe to it directly. Interactive children are
 * created at absolute UI coordinates so the audit registry matches the screen.
 */
import Phaser from 'phaser';
import type { Rect, ViewportModel } from '../../boot/viewport';
import { countWords } from './card';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createToolButton, type BaseButtonHandle } from './buttons';
import { createPixelText, destroyPixelText } from '../text';

export type SheetOptions = {
  body: string;
  onClose: () => void;
};

export type SheetHandle = {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.NineSlice;
  rect: Rect;
  close: BaseButtonHandle;
  setOpen(v: boolean): void;
  destroy(): void;
};

/** Pure sheet geometry, shared with unit checks. */
export function sheetLayout(vp: ViewportModel): Rect {
  const availW = vp.uiW - vp.uiSafe.left - vp.uiSafe.right;
  const availH = vp.uiH - vp.uiSafe.top - vp.uiSafe.bottom - 44;
  const w =
    vp.family === 'stacked' ? Math.min(360, availW) : Math.min(320, Math.max(1, availW - 16));
  const h =
    vp.family === 'stacked'
      ? Math.min(Math.round(vp.uiH * 0.4), Math.max(1, availH))
      : Math.min(360, Math.max(1, availH));
  return { x: Math.floor((vp.uiW - w) / 2), y: vp.uiH - vp.uiSafe.bottom - h, w, h };
}

/** Build the sheet at its final viewport coordinates; no later repositioning. */
export function createBottomSheet(
  scene: Phaser.Scene,
  vp: ViewportModel,
  options: SheetOptions,
): SheetHandle {
  const { body, onClose } = options;
  const rect = sheetLayout(vp);
  const container = scene.add.container(rect.x, rect.y);
  const bg = makeSlice(scene, SLICE_SKINS.sheet_oak, rect.w, rect.h);
  bg.setInteractive(
    new Phaser.Geom.Rectangle(0, 0, rect.w, rect.h),
    Phaser.Geom.Rectangle.Contains,
  );
  container.add(bg);
  // Close sits at (w - 40, 8) in sheet-local space; its audit rect is absolute.
  const close = createToolButton(scene, {
    id: 'sheet.close',
    x: rect.x + rect.w - 40,
    y: rect.y + 8,
    zone: 'sheet',
    group: 'sheet',
    onClick: onClose,
  });
  const label = createPixelText(scene, {
    id: 'sheet.body',
    x: rect.x + 12,
    y: rect.y + 12,
    text: body,
    role: 'body',
    color: 'ink',
    parentRect: rect,
  });
  return {
    container,
    bg,
    rect,
    close,
    setOpen: (v: boolean) => {
      container.setVisible(v);
      close.setVisible(v);
      label.setVisible(v);
    },
    destroy: () => {
      close.destroy();
      destroyPixelText('sheet.body', label);
      container.destroy();
    },
  };
}

/** Pure word-count probe for tests and callers (<= 12 per U7). */
export const sheetWords = (body: string): number => countWords(body);
