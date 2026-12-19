/** G1.6 stamp: 64x30 non-interactive UiCopy (kind: 'stamp'). */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import { countWords } from './card';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';
import type { Rect } from '../../boot/viewport';

export const STAMP_W = 64;
export const STAMP_H = 30;

export type StampHandle = {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  destroy(): void;
};

export function createStamp(
  scene: Phaser.Scene,
  options: { id: string; x: number; y: number; label: string },
): StampHandle {
  const { id, x, y, label } = options;
  const container = scene.add.container(x, y);
  container.add(makeSlice(scene, SLICE_SKINS.tab_bookmark, STAMP_W, STAMP_H));
  const rect: Rect = { x, y, w: STAMP_W, h: STAMP_H };
  registerCopy(id, 'stamp', countWords(label), rect);
  const text = createPixelText(scene, {
    id: `${id}.label`,
    x: x + 4,
    y: y + 11,
    text: label,
    role: 'body',
    color: 'ink',
    parentRect: rect,
  });
  return {
    container,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      text.setVisible(v);
      setCopyVisible(id, v);
      setTextVisible(`${id}.label`, v);
    },
    setPosition: (nx: number, ny: number) => {
      container.setPosition(nx, ny);
      const parent: Rect = { x: nx, y: ny, w: STAMP_W, h: STAMP_H };
      registerCopy(id, 'stamp', countWords(label), parent);
      setPixelTextPosition(text, `${id}.label`, nx + 4, ny + 11, parent, label, 7);
    },
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.label`, text);
      container.destroy();
    },
  };
}
