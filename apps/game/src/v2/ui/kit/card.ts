/** G1.5 parchment info card (96x120). Non-interactive; registers UiCopy. */
import type Phaser from 'phaser';
import { registerCopy, setCopyVisible, setTextVisible, unregisterCopy } from '../audit';
import type { Rect } from '../../boot/viewport';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText, setPixelTextPosition, wrapPixelText } from '../text';

export type CardOptions = {
  id: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  title: string;
  body: string;
  /** Titles longer than eight characters need a smaller cap to stay in the card. */
  titleCapHeight?: number;
};

export const CARD_W = 96;
export const CARD_H = 120;

export const cardPadX = (cardW: number): number => (cardW < CARD_W ? 6 : 8);

/**
 * Rightmost text width that keeps ink clear of the card_parchment accent
 * rule. The nine-slice paints a 1px teal rule at cardW-9 (source column
 * w-i+1 with i=10); reserve that column plus a 2px interior gap, so ink
 * ends no later than cardW-11. Callers pass this as fitLine's maxWidth:
 * cap height (type size) is preserved and only horizontal advance is
 * squeezed when the label would otherwise touch the rule.
 */
export const cardTextMaxWidth = (cardW: number): number =>
  Math.max(1, cardW - cardPadX(cardW) - 11);

/** Wrap body copy only when a narrow card (e.g. 320px Large UI) cannot fit it on one line. */
export const cardBodyText = (body: string, cardW: number): string =>
  wrapPixelText(body, Math.max(1, cardW - cardPadX(cardW) - 9), 7);

export const countWords = (s: string): number => s.split(/\s+/).filter(Boolean).length;

export function createCard(
  scene: Phaser.Scene,
  options: CardOptions,
): {
  container: Phaser.GameObjects.Container;
  setVisible(v: boolean): void;
  setPosition(x: number, y: number): void;
  /** Move and resize the card (e.g. narrow Large UI stacked phone layout). */
  setBounds(r: Rect, titleCapHeight?: number): void;
  /** Restamp the copy after a re-deal without recreating the whole card. */
  setCopy(title: string, body: string): void;
  destroy(): void;
} {
  const { id, x, y, title, body, titleCapHeight } = options;
  let currentTitle = title;
  let currentBody = body;
  let currentX = x;
  let currentY = y;
  let currentW = options.w ?? CARD_W;
  let currentH = options.h ?? CARD_H;
  let currentCap = titleCapHeight ?? 14;
  const padX = (): number => cardPadX(currentW);
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, SLICE_SKINS.card_parchment, currentW, currentH);
  container.add(bg);
  registerCopy(id, 'card', countWords(`${title} ${body}`), {
    x,
    y,
    w: currentW,
    h: currentH,
  });
  const titleText = createPixelText(scene, {
    id: `${id}.title`,
    x: x + padX(),
    y: y + 8,
    text: title,
    role: 'title',
    color: 'ink',
    parentRect: { x, y, w: currentW, h: currentH },
    capHeightUi: titleCapHeight,
    maxWidth: cardTextMaxWidth(currentW),
  });
  const bodyText = createPixelText(scene, {
    id: `${id}.body`,
    x: x + padX(),
    y: y + 38,
    text: cardBodyText(body, currentW),
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: currentW, h: currentH },
    maxWidth: cardTextMaxWidth(currentW),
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
      w: currentW,
      h: currentH,
    });
    if (wasVisible === false) setCopyVisible(id, false);
    const parent: Rect = { x: currentX, y: currentY, w: currentW, h: currentH };
    const px = padX();
    setPixelTextPosition(
      titleText,
      `${id}.title`,
      currentX + px,
      currentY + (currentH < 78 ? 4 : 8),
      parent,
      currentTitle,
      currentCap,
      cardTextMaxWidth(currentW),
    );
    setPixelTextPosition(
      bodyText,
      `${id}.body`,
      currentX + px,
      currentY + (currentH < 78 ? 20 : 38),
      parent,
      cardBodyText(currentBody, currentW),
      7,
      cardTextMaxWidth(currentW),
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
    setBounds: (r: Rect, nextTitleCap?: number) => {
      const sizeChanged = r.w !== currentW || r.h !== currentH;
      currentX = r.x;
      currentY = r.y;
      currentW = r.w;
      currentH = r.h;
      if (sizeChanged) bg.setSize(currentW, currentH);
      if (nextTitleCap !== undefined && nextTitleCap !== currentCap) {
        currentCap = nextTitleCap;
        titleText.setFontSize?.(currentCap);
      }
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
