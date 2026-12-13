/** G1.5 speech bubble (36x36). Non-interactive visual; no target registration. */
import type Phaser from 'phaser';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { setTextVisible } from '../audit';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';

export type BubbleOptions = { id: string; x: number; y: number; text: string };
export const BUBBLE_W = 36;
export const BUBBLE_H = 36;

export function createBubble(
  scene: Phaser.Scene,
  options: BubbleOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  destroy(): void;
} {
  const { id, x, y, text } = options;
  const container = scene.add.container(x, y);
  container.add(makeSlice(scene, SLICE_SKINS.bubble_cream, BUBBLE_W, BUBBLE_H));
  const label = createPixelText(scene, {
    id: `${id}.label`,
    x: x + 8,
    y: y + 12,
    text,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: BUBBLE_W, h: BUBBLE_H },
  });
  return {
    container,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      label.setVisible(v);
      setTextVisible(`${id}.label`, v);
    },
    setPosition: (nx: number, ny: number) => {
      container.setPosition(nx, ny);
      setPixelTextPosition(
        label,
        `${id}.label`,
        nx + 8,
        ny + 12,
        { x: nx, y: ny, w: BUBBLE_W, h: BUBBLE_H },
        text,
        7,
      );
    },
    destroy: () => {
      destroyPixelText(`${id}.label`, label);
      container.destroy();
    },
  };
}
