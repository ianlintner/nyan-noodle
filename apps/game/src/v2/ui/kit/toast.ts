/** G1.5 lantern toast (200x32). Non-interactive; registers UiCopy. */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText } from '../text';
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
      setCopyVisible(id, v);
      setTextVisible(`${id}.body`, v);
    },
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.body`, text);
      container.destroy();
    },
  };
}
