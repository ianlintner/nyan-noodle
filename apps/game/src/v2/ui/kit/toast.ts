/** G1.5 lantern toast (200x32). Non-interactive; registers UiCopy. */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';
import type { Rect } from '../../boot/viewport';
import { countWords } from './card';

export type ToastOptions = { id: string; x: number; y: number; body: string };

export const TOAST_W = 200;
export const TOAST_H = 32;

export function createToast(
  scene: Phaser.Scene,
  options: ToastOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  destroy(): void;
} {
  const { id, x, y, body } = options;
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, SLICE_SKINS.toast_lantern, TOAST_W, TOAST_H);
  container.add(bg);
  registerCopy(id, 'toast', countWords(body), { x, y, w: TOAST_W, h: TOAST_H });
  const text = createPixelText(scene, {
    id: `${id}.body`,
    x: x + 8,
    y: y + 12,
    text: body,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: TOAST_W, h: TOAST_H },
  });
  return {
    container,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      text.setVisible(v);
      setCopyVisible(id, v);
      setTextVisible(`${id}.body`, v);
    },
    setPosition: (nx: number, ny: number) => {
      container.setPosition(nx, ny);
      const wasVisible = (
        globalThis as unknown as {
          __nyanUi?: { snapshot: () => { copy: Array<{ id: string }> } };
        }
      ).__nyanUi
        ?.snapshot()
        .copy.some((c) => c.id === id);
      registerCopy(id, 'toast', countWords(body), { x: nx, y: ny, w: TOAST_W, h: TOAST_H });
      if (wasVisible === false) setCopyVisible(id, false);
      const parent: Rect = { x: nx, y: ny, w: TOAST_W, h: TOAST_H };
      setPixelTextPosition(text, `${id}.body`, nx + 8, ny + 12, parent, body, 7);
    },
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.body`, text);
      container.destroy();
    },
  };
}
