/** NN-G4.4 pure catalogue geometry. No Phaser, no DOM. See ticket §4 for exact bounds. */
import type { Rect, ViewportModel } from '../boot/viewport';

export type CatalogTab = 'recipes' | 'kitchen' | 'staff' | 'expand';
export const CATALOG_TABS: readonly CatalogTab[] = ['recipes', 'kitchen', 'staff', 'expand'];

export type CatalogLayout = {
  family: 'stacked' | 'side';
  sheet: Rect;
  close: Rect;
  tabs: readonly Rect[];
  cards: readonly Rect[];
  cardCta: readonly Rect[];
  prev: Rect;
  next: Rect;
  /** Morning entry point; no HUD chip overlap. */
  morningEntry: Rect;
  /** Closing strip: next day, shop and settings (settings is a coincident alias pair). */
  nextDay: Rect;
  catalogButton: Rect;
  settingsButton: Rect;
};

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Exact, testable sheet/target geometry for the current viewport. */
export function catalogLayout(vp: ViewportModel, hudTop: Rect): CatalogLayout {
  const availW = Math.min(vp.uiFrameW, vp.uiW - vp.uiSafe.left - vp.uiSafe.right);
  const topBound = hudTop.y + hudTop.h + 6;
  const availH = vp.uiH - vp.uiSafe.bottom - topBound - 4;
  const stacked = vp.family === 'stacked';
  const sheetW = stacked ? Math.min(360, availW - 8) : Math.min(480, availW - 12);
  const sheetH = stacked ? Math.min(272, availH) : Math.min(184, availH);
  const sheetX = stacked
    ? Math.floor((vp.uiW - sheetW) / 2)
    : Math.floor(vp.uiFrameX + (vp.uiFrameW - sheetW) / 2);
  const sheetY = stacked
    ? vp.uiH - vp.uiSafe.bottom - sheetH - 4
    : topBound + Math.floor((availH - sheetH) / 2);

  const close = stacked
    ? rect(sheetX + sheetW - 38, sheetY + 6, 32, 32)
    : rect(sheetX + sheetW - 40, sheetY + 6, 32, 32);
  const tabs = stacked
    ? CATALOG_TABS.map((_, i) =>
        rect(
          sheetX + 6 + i * (Math.floor((sheetW - 12 - 18) / 4) + 6),
          sheetY + 44,
          Math.floor((sheetW - 12 - 18) / 4),
          32,
        ),
      )
    : CATALOG_TABS.map((_, i) => rect(sheetX + 8 + i * 96, sheetY + 6, 90, 32));

  const cards: Rect[] = [];
  const cardCta: Rect[] = [];
  if (stacked) {
    for (let i = 0; i < 3; i++) {
      const y = sheetY + 82 + i * 50;
      cards.push(rect(sheetX + 6, y, sheetW - 12, 44));
      cardCta.push(rect(sheetX + sheetW - 84, y + 6, 78, 32));
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const x = sheetX + 8 + i * 157;
      cards.push(rect(x, sheetY + 44, 149, 94));
      cardCta.push(rect(x + 20, sheetY + 102, 110, 32));
    }
  }

  const prev = stacked
    ? rect(sheetX + 6, sheetY + 232, 48, 32)
    : rect(sheetX + 8, sheetY + 144, 64, 32);
  const next = stacked
    ? rect(sheetX + sheetW - 54, sheetY + 232, 48, 32)
    : rect(sheetX + sheetW - 72, sheetY + 144, 64, 32);

  const morningEntry = stacked
    ? rect(vp.uiW - vp.uiSafe.right - 78, hudTop.y + hudTop.h + 8, 72, 32)
    : rect(hudTop.x + 466 - 60, hudTop.y + 2, 54, 32);
  const nextDay = rect(
    vp.uiFrameX + Math.floor(vp.uiFrameW / 2) - 95,
    vp.uiH - vp.uiSafe.bottom - 40,
    92,
    32,
  );
  const catalogButton = rect(nextDay.x + 98, nextDay.y, 54, 32);
  const settingsButton = rect(catalogButton.x + 60, nextDay.y, 32, 32);
  return {
    family: vp.family,
    sheet: rect(sheetX, sheetY, sheetW, sheetH),
    close,
    tabs,
    cards,
    cardCta,
    prev,
    next,
    morningEntry,
    nextDay,
    catalogButton,
    settingsButton,
  };
}

/** True when two UI rects overlap (strict, shared edges do not collide). */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
