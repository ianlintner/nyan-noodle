/** G1.5 parchment info card (96x120). Non-interactive; registers UiCopy. */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText } from '../text';

export type CardOptions = {
  id: string;
  x: number;
  y: number;
  title: string;
  body: string;
};

export const CARD_W = 96;
export const CARD_H = 120;

export const countWords = (s: string): number => s.split(/\s+/).filter(Boolean).length;

export function createCard(
  scene: Phaser.Scene,
  options: CardOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  destroy(): void;
} {
  const { id, x, y, title, body } = options;
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, SLICE_SKINS.card_parchment, CARD_W, CARD_H);
  container.add(bg);
  registerCopy(id, 'card', countWords(`${title} ${body}`), {
    x,
    y,
    w: CARD_W,
    h: CARD_H,
  });
  const titleText = createPixelText(scene, {
    id: `${id}.title`,
    x: x + 8,
    y: y + 8,
    text: title,
    role: 'title',
    color: 'ink',
    parentRect: { x, y, w: CARD_W, h: CARD_H },
  });
  const bodyText = createPixelText(scene, {
    id: `${id}.body`,
    x: x + 8,
    y: y + 38,
    text: body,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: CARD_W, h: CARD_H },
  });
  return {
    container,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      setCopyVisible(id, v);
      setTextVisible(`${id}.title`, v);
      setTextVisible(`${id}.body`, v);
    },
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.title`, titleText);
      destroyPixelText(`${id}.body`, bodyText);
      container.destroy();
    },
  };
}
