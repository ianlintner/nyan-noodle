/** NN-G4.4 pure catalogue geometry. No Phaser, no DOM. See ticket §4 for exact bounds. */
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';

export type CatalogTab = 'recipes' | 'kitchen' | 'staff' | 'expand';
export const CATALOG_TABS: readonly CatalogTab[] = ['recipes', 'kitchen', 'staff', 'expand'];

export type CatalogLayout = {
  family: 'stacked' | 'side';
  /** Short side screens: the pager moves into the tab strip. */
  compact: boolean;
  /** Very narrow stacked screens: short tab, pager and price labels. */
  narrow: boolean;
  sheet: Rect;
  close: Rect;
  tabs: readonly Rect[];
  cards: readonly Rect[];
  cardCta: readonly Rect[];
  prev: Rect;
  next: Rect;
  /** Baseline box for the purchase message. */
  status: Rect;
  /** Morning entry point; no HUD chip overlap. */
  morningEntry: Rect;
  entryBeside: boolean;
};

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Leave an eight-unit gap between rows and above the bottom safe edge.
 * On short phones reclaim blank parchment, not type size or an entire special. */
export const morningRowHeight = (vp: ViewportModel, top: number): number =>
  Math.min(120, Math.floor((vp.uiH - vp.uiSafe.bottom - top - 16) / 2));

/** Exact, testable sheet/target geometry for the current viewport. */
export function catalogLayout(vp: ViewportModel, hudTop: Rect): CatalogLayout {
  const availW = Math.min(vp.uiFrameW, vp.uiW - vp.uiSafe.left - vp.uiSafe.right);
  const topBound = hudTop.y + hudTop.h + 6;
  const availH = vp.uiH - vp.uiSafe.bottom - topBound - 4;
  const stacked = vp.family === 'stacked';
  const sheetW = stacked ? Math.min(360, availW - 8) : Math.min(480, availW - 12);
  const compact = !stacked && availH < 184;
  const narrow = stacked && sheetW < 200;
  const sheetH = stacked ? Math.min(272, availH) : Math.min(184, availH);
  const x = stacked
    ? Math.floor((vp.uiW - sheetW) / 2)
    : Math.floor(vp.uiFrameX + (vp.uiFrameW - sheetW) / 2);
  const y = stacked
    ? vp.uiH - vp.uiSafe.bottom - sheetH - 4
    : topBound + Math.floor((availH - sheetH) / 2);

  const close = stacked
    ? rect(x + sheetW - 38, y + 6, 32, 32)
    : rect(x + sheetW - 40, y + (compact ? 4 : 6), 32, 32);
  const cards: Rect[] = [];
  const cardCta: Rect[] = [];
  let tabs: Rect[];
  let prev: Rect;
  let next: Rect;
  let status: Rect;
  if (stacked) {
    // Full names get the room their letters need; short ones share it equally.
    const ink = narrow ? [23, 23, 23, 23] : [41, 41, 29, 35];
    const pad = Math.floor((sheetW - 30 - ink.reduce((a, b) => a + b)) / 4);
    let left = x + 6;
    tabs = ink.map((w) => {
      const tab = rect(left, y + 44, w + pad, 32);
      left += tab.w + 6;
      return tab;
    });
    const ctaW = narrow ? 60 : 78;
    for (let i = 0; i < 3; i++) {
      const top = y + 82 + i * 50;
      // 48 tall: the parchment art rules a line 9 px above the foot, under the fourth text line.
      cards.push(rect(x + 6, top, sheetW - 12, 48));
      cardCta.push(rect(x + sheetW - 12 - ctaW, top + 8, ctaW, 32));
    }
    const pageW = narrow ? 32 : 48;
    prev = rect(x + 6, y + 232, pageW, 32);
    next = rect(x + sheetW - 6 - pageW, y + 232, pageW, 32);
    status = rect(prev.x + pageW + 4, y + 243, sheetW - 2 * pageW - 20, 11);
  } else {
    // Compact strip: 4 tabs, prev, next and close share one row.
    const tabW = Math.min(90, Math.floor((sheetW - (compact ? 150 : 72)) / 4));
    tabs = CATALOG_TABS.map((_, i) =>
      rect(x + 8 + i * (tabW + 6), y + (compact ? 4 : 6), tabW, 32),
    );
    const cardW = Math.floor((sheetW - 32) / 3);
    const top = y + (compact ? 40 : 44);
    const cardH = compact ? sheetH - 54 : 94;
    const ctaW = Math.min(110, cardW - 12);
    for (let i = 0; i < 3; i++) {
      const left = x + 8 + i * (cardW + 8);
      cards.push(rect(left, top, cardW, cardH));
      cardCta.push(rect(left + Math.ceil((cardW - ctaW) / 2), top + cardH - 36, ctaW, 32));
    }
    prev = compact ? rect(close.x - 76, close.y, 32, 32) : rect(x + 8, y + 144, 64, 32);
    next = compact ? rect(close.x - 38, close.y, 32, 32) : rect(x + sheetW - 72, y + 144, 64, 32);
    status = compact
      ? rect(x + 8, y + sheetH - 12, sheetW - 16, 11)
      : rect(x + 80, y + 155, sheetW - 160, 11);
  }

  const under = hudTop.y + hudTop.h + 8;
  // Too short for the entry above two rows of morning cards: it moves beside the third card.
  const entryBeside = stacked && under + 40 + 2 * 120 + 8 > vp.uiH - vp.uiSafe.bottom - 8;
  const rowH = morningRowHeight(vp, under);
  const morningEntry = !stacked
    ? rect(layout(vp).gearBtn.x - 60, hudTop.y + 2, 54, 32)
    : entryBeside
      ? rect(vp.uiW - vp.uiSafe.right - 48, under + rowH + 8 + Math.floor((rowH - 32) / 2), 44, 32)
      : rect(vp.uiW - vp.uiSafe.right - 78, under, 72, 32);
  return {
    family: vp.family,
    compact,
    narrow,
    sheet: rect(x, y, sheetW, sheetH),
    close,
    tabs,
    cards,
    cardCta,
    prev,
    next,
    status,
    morningEntry,
    entryBeside,
  };
}

/** True when two UI rects overlap (strict, shared edges do not collide). */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
