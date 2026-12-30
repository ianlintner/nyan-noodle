/** G1.5 lantern toast (200x32). Non-interactive; registers UiCopy. */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import {
  createPixelText,
  destroyPixelText,
  measurePixelText,
  setPixelTextPosition,
  wrapPixelText,
} from '../text';
import type { Rect } from '../../boot/viewport';
import { countWords } from './card';

export type ToastOptions = { id: string; x: number; y: number; body: string; w?: number };

export const TOAST_W = 200;
export const TOAST_H = 32;
const TOAST_PAD_X = 8;

/** Compute wrapped copy, dimensions and text offset for a toast of width `w`. */
export function toastMetrics(
  body: string,
  w: number = TOAST_W,
): { text: string; w: number; h: number; textX: number; textY: number } {
  const text = wrapPixelText(body, Math.max(1, w - TOAST_PAD_X * 2), 7);
  const box = measurePixelText(text, 7);
  const multiline = text.includes('\n');
  const h = multiline ? Math.max(TOAST_H, box.h + 14) : TOAST_H;
  const textY = multiline ? Math.floor((h - box.h) / 2) : 12;
  return { text, w, h, textX: TOAST_PAD_X, textY };
}

export function createToast(
  scene: Phaser.Scene,
  options: ToastOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  setBounds(x: number, y: number, w?: number): void;
  destroy(): void;
} {
  const { id, x, y, body } = options;
  let currentW = options.w ?? TOAST_W;
  let m = toastMetrics(body, currentW);
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, SLICE_SKINS.toast_lantern, m.w, m.h);
  container.add(bg);
  registerCopy(id, 'toast', countWords(body), { x, y, w: m.w, h: m.h });
  const text = createPixelText(scene, {
    id: `${id}.body`,
    x: x + m.textX,
    y: y + m.textY,
    text: m.text,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: m.w, h: m.h },
  });
  const setBounds = (nx: number, ny: number, nw: number = currentW): void => {
    const next = toastMetrics(body, nw);
    if (next.w !== m.w || next.h !== m.h) bg.setDisplaySize?.(next.w, next.h);
    currentW = next.w;
    m = next;
    container.setPosition(nx, ny);
    const wasVisible = (
      globalThis as unknown as {
        __nyanUi?: { snapshot: () => { copy: Array<{ id: string }> } };
      }
    ).__nyanUi
      ?.snapshot()
      .copy.some((c) => c.id === id);
    registerCopy(id, 'toast', countWords(body), { x: nx, y: ny, w: m.w, h: m.h });
    if (wasVisible === false) setCopyVisible(id, false);
    const parent: Rect = { x: nx, y: ny, w: m.w, h: m.h };
    setPixelTextPosition(text, `${id}.body`, nx + m.textX, ny + m.textY, parent, m.text, 7);
  };
  return {
    container,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      text.setVisible(v);
      setCopyVisible(id, v);
      setTextVisible(`${id}.body`, v);
    },
    setPosition: (nx: number, ny: number) => setBounds(nx, ny, currentW),
    setBounds,
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.body`, text);
      container.destroy();
    },
  };
}
