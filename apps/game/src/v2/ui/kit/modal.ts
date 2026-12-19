/**
 * G1.6 modal dialog: centred parchment frame with a UiCopy body and a Done
 * primary button. All interactive children use absolute UI coordinates so
 * their audit rects match the screen exactly.
 */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../../boot/viewport';
import { countWords } from './card';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPrimaryButton, type BaseButtonHandle } from './buttons';
import { createPixelText, destroyPixelText } from '../text';

export const MODAL_W = 210;
export const MODAL_H = 160;

export type ModalHandle = {
  container: Phaser.GameObjects.Container;
  rect: Rect;
  done: BaseButtonHandle;
  setOpen(v: boolean): void;
  destroy(): void;
};

/** Pure centred modal geometry, shared with unit checks. */
export function modalLayout(vp: ViewportModel): Rect {
  const w = Math.min(MODAL_W, Math.max(1, vp.uiW - vp.uiSafe.left - vp.uiSafe.right - 16));
  const h = Math.min(MODAL_H, Math.max(1, vp.uiH - vp.uiSafe.top - vp.uiSafe.bottom - 44));
  return {
    x: Math.floor((vp.uiW - w) / 2),
    y: Math.max(vp.uiSafe.top + 44, Math.floor((vp.uiH - h) / 2)),
    w,
    h,
  };
}

export function createModal(
  scene: Phaser.Scene,
  vp: ViewportModel,
  options: { body: string; onDone: () => void },
): ModalHandle {
  const { body, onDone } = options;
  const rect = modalLayout(vp);
  const container = scene.add.container(rect.x, rect.y);
  container.add(makeSlice(scene, SLICE_SKINS.modal_frame, rect.w, rect.h));
  const done = createPrimaryButton(scene, {
    id: 'modal.done',
    x: rect.x + Math.floor((rect.w - 112) / 2),
    y: rect.y + rect.h - 42,
    label: 'Done',
    uiW: 112,
    uiH: 34,
    zone: 'sheet',
    group: 'modal',
    onClick: onDone,
  });
  const label = createPixelText(scene, {
    id: 'modal.body',
    x: rect.x + 12,
    y: rect.y + 16,
    text: body,
    role: 'body',
    color: 'ink',
    parentRect: rect,
  });
  return {
    container,
    rect,
    done,
    setOpen: (v: boolean) => {
      container.setVisible(v);
      done.setVisible(v);
      label.setVisible(v);
    },
    destroy: () => {
      done.destroy();
      destroyPixelText('modal.body', label);
      container.destroy();
    },
  };
}

/** Pure word-count probe (<= 12 per U7). */
export const modalWords = (body: string): number => countWords(body);
