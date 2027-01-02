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

/**
 * Vertical offsets (UI px) for title/body inside a card of height `h`.
 * Short cards pack the title, every wrapped body line, and the 11px tag
 * against the tag's rule-clearing position (see cardTagY) without shrinking
 * type: the body starts `bodyLines * 11` px above the tag and the title
 * starts one title line above the body.
 */
export const cardTextOffsets = (
  h: number,
  titleCapHeight: number = 7,
  bodyLines: number = 1,
): { title: number; body: number } => {
  // Title line height scales with the cap (11px at cap 7); body lines and
  // the tag are fixed 11px lines. Packing must use the actual title height
  // and wrapped body line count, not assume 11px / one line.
  const titleH = Math.max(11, Math.round((11 * titleCapHeight) / 7));
  const lines = Math.max(1, bodyLines);
  const tag = cardTagY(h);
  if (h >= 78) {
    const body = Math.max(38, 8 + titleH);
    if (body + lines * 11 <= tag) return { title: 8, body };
  }
  // Short cards: back title/body up from the tag's rule-clearing position.
  const body = tag - lines * 11;
  return { title: body - titleH, body };
};

/** Wrapped line count of the body as actually drawn in a card of width `w`. */
const bodyLineCount = (body: string, cardW: number): number =>
  cardBodyText(body, cardW).split('\n').length;

/**
 * Tag offset keeping its full 11px line (descenders included) 2px clear of
 * the bottom accent rule, which the nine-slice paints at h-9: ink must end
 * by h-11, so y <= h-22. Tall cards keep the historical 70.
 */
export const cardTagY = (h: number): number => Math.min(70, h - 22);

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
    y: y + cardTextOffsets(currentH, titleCapHeight ?? 14, bodyLineCount(body, currentW)).title,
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
    y: y + cardTextOffsets(currentH, titleCapHeight ?? 14, bodyLineCount(body, currentW)).body,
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
      currentY + cardTextOffsets(currentH, currentCap, bodyLineCount(currentBody, currentW)).title,
      parent,
      currentTitle,
      currentCap,
      cardTextMaxWidth(currentW),
    );
    setPixelTextPosition(
      bodyText,
      `${id}.body`,
      currentX + px,
      currentY + cardTextOffsets(currentH, currentCap, bodyLineCount(currentBody, currentW)).body,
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
