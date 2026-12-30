/** NN-G4.4 pure catalogue geometry. No Phaser, no DOM. See ticket §4 for exact bounds. */
import type { Rect, ViewportModel } from '../boot/viewport';
import { inlineShop, layout } from './layout/table';

export type CatalogTab = 'recipes' | 'kitchen' | 'staff' | 'expand';
export const CATALOG_TABS: readonly CatalogTab[] = ['recipes', 'kitchen', 'staff', 'expand'];

export type CatalogLayout = {
  family: 'stacked' | 'side';
  rows: boolean;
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
  const frame = layout(vp).hudTop;
  const availW = frame.w;
  const topBound = hudTop.y + hudTop.h + 6;
  const availH = vp.uiH - vp.uiSafe.bottom - topBound - 4;
  const stacked = availH >= 178 && (vp.family === 'stacked' || availW < 216);
  const sheetW = stacked
    ? Math.min(360, availW - (availW < 166 ? 4 : 8))
    : Math.min(480, availW - 12);
  const compact = !stacked && availH < 184;
  // Below this size the seven controls no longer fit in one strip or the
  // price button would cover card copy. Page horizontal cards instead.
  const rows = stacked || sheetW < 278 || availH < 144;
  const narrow = rows && sheetW < 200;
  const sheetH = Math.min(stacked ? 272 : 184, availH);
  const x = frame.x + Math.floor((availW - sheetW) / 2);
  const y = stacked
    ? vp.uiH - vp.uiSafe.bottom - sheetH - 4
    : topBound + Math.floor((availH - sheetH) / 2);
  const close = stacked
    ? rect(x + sheetW - 38, y + 6, 32, 32)
    : rect(x + sheetW - 40, y + (rows ? 2 : compact ? 4 : 6), 32, 32);
  const cards: Rect[] = [];
  const cardCta: Rect[] = [];
  let tabs: Rect[];
  let prev: Rect;
  let next: Rect;
  let status: Rect;
  if (rows) {
    const ink = narrow || !stacked ? [23, 23, 23, 23] : [41, 41, 29, 35];
    const margin = sheetW < 158 ? 4 : 6;
    const strip = stacked ? sheetW : sheetW - 40;
    const pad = Math.floor((strip - 2 * margin - 18 - ink.reduce((a, b) => a + b)) / 4);
    let left = x + margin;
    tabs = ink.map((w) => {
      const tab = rect(left, y + (stacked ? 44 : 2), w + pad, 32);
      left += tab.w + 6;
      return tab;
    });
    const ctaW = narrow ? Math.min(60, sheetW - 102) : 78;
    const start = stacked ? 82 : 36;
    const rowH = stacked ? 50 : 44;
    const count = Math.max(1, Math.floor((sheetH - start - 40) / rowH));
    for (let i = 0; i < count; i++) {
      const top = y + start + i * rowH;
      cards.push(rect(x + 6, top, sheetW - 12, rowH - 2));
      cardCta.push(rect(x + sheetW - 10 - ctaW, top + (rowH - 34) / 2, ctaW, 32));
    }
    const pageW = narrow || !stacked ? 32 : 48;
    const footer = y + sheetH - (stacked ? 40 : 36);
    prev = rect(x + 6, footer, pageW, 32);
    next = rect(x + sheetW - 6 - pageW, footer, pageW, 32);
    status = rect(prev.x + pageW + 4, footer, sheetW - 2 * pageW - 20, 32);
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
  const inline = inlineShop(vp);
  const entryBeside =
    !inline && availW < 304 && under + 40 + 2 * 120 + 8 > vp.uiH - vp.uiSafe.bottom - 8;
  const rowH = morningRowHeight(vp, under);
  const morningEntry =
    inline ??
    (entryBeside
      ? rect(vp.uiW - vp.uiSafe.right - 48, under + rowH + 8 + Math.floor((rowH - 32) / 2), 44, 32)
      : rect(vp.uiW - vp.uiSafe.right - 78, under, 72, 32));
  return {
    family: stacked ? 'stacked' : 'side',
    rows,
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
