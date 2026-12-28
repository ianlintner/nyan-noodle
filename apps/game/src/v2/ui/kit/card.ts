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
  /** Restamp the copy after a re-deal without recreating the whole card. */
  setCopy(title: string, body: string): void;
  destroy(): void;
} {
  const { id, x, y, title, body, titleCapHeight } = options;
  let currentTitle = title;
  let currentBody = body;
  let currentX = x;
  let currentY = y;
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
  const stamp = (): void => {
    container.setPosition(currentX, currentY);
    const wasVisible = (
      globalThis as unknown as {
        __nyanUi?: { snapshot: () => { copy: Array<{ id: string }> } };
      }
    ).__nyanUi
      ?.snapshot()
      .copy.some((c) => c.id === id);
    registerCopy(id, 'card', countWords(`${currentTitle} ${currentBody}`), {
      x: currentX,
      y: currentY,
      w: CARD_W,
      h: CARD_H,
    });
    if (wasVisible === false) setCopyVisible(id, false);
    const parent: Rect = { x: currentX, y: currentY, w: CARD_W, h: CARD_H };
    setPixelTextPosition(
      titleText,
      `${id}.title`,
      currentX + 8,
      currentY + 8,
      parent,
      currentTitle,
      titleCapHeight ?? 14,
    );
    setPixelTextPosition(
      bodyText,
      `${id}.body`,
      currentX + 8,
      currentY + 38,
      parent,
      currentBody,
      7,
    );
  };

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
      currentX = nx;
      currentY = ny;
      stamp();
    },
    setCopy: (title: string, body: string) => {
      currentTitle = title;
      currentBody = body;
      stamp();
    },
    destroy: () => {
      unregisterCopy(id);
      destroyPixelText(`${id}.title`, titleText);
      destroyPixelText(`${id}.body`, bodyText);
      container.destroy();
    },
  };
}
