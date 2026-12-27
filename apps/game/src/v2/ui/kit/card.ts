/** G1.5 parchment info card (96x120). Non-interactive; registers UiCopy. */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import type { Rect } from '../../boot/viewport';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';

export type CardOptions = {
  id: string;
  x: number;
  y: number;
  title: string;
  body: string;
  /** Titles longer than eight characters need a smaller cap to stay in the card. */
  titleCapHeight?: number;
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
  setPosition(x: number, y: number): void;
  destroy(): void;
} {
  const { id, x, y, title, body, titleCapHeight } = options;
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
    capHeightUi: titleCapHeight,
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
      titleText.setVisible(v);
      bodyText.setVisible(v);
      setCopyVisible(id, v);
      setTextVisible(`${id}.title`, v);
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
      registerCopy(id, 'card', countWords(`${title} ${body}`), {
        x: nx,
        y: ny,
        w: CARD_W,
        h: CARD_H,
      });
      if (wasVisible === false) setCopyVisible(id, false);
      const parent: Rect = { x: nx, y: ny, w: CARD_W, h: CARD_H };
      setPixelTextPosition(
        titleText,
        `${id}.title`,
        nx + 8,
        ny + 8,
        parent,
        title,
        titleCapHeight ?? 14,
      );
      setPixelTextPosition(bodyText, `${id}.body`, nx + 8, ny + 38, parent, body, 7);
    },
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.title`, titleText);
      destroyPixelText(`${id}.body`, bodyText);
      container.destroy();
    },
  };
}
