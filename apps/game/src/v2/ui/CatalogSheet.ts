/** NN-G4.4 self-contained tabbed catalogue sheet; no kit/sheet.ts or kit/tabs.ts. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import {
  buildHandle,
  createToolButton,
  isPrimaryButtonEvent,
  type BaseButtonHandle,
} from './kit/buttons';
import { SLICE_SKINS, makeSlice, sliceColor } from './kit/nineSlice';
import { createPixelText, destroyPixelText, measurePixelText } from './text';
import { registerCopy, setTextVisible, unregisterCopy } from './audit';
import { layout } from './layout/table';
import { coasterLayout } from './CoasterModal';
import { isTap } from './gesture';
import { morningSlots } from './MorningTray';
import { TOAST_H, TOAST_W, toastMetrics } from './kit/toast';
import { catalogLayout, CATALOG_TABS, type CatalogLayout, type CatalogTab } from './catalogLayout';
import { catalogCards, catalogPages, type CatalogCard } from './catalogCards';
import type { SimState } from '@nyan-noodle/sim';
import type { ShopAction } from '../meta/shopActions';

/** Treat consecutive presses this close together at the same target as one gesture. */
export const DOUBLE_TAP_MS = 500;

const TAB_SHORT: Record<CatalogTab, string> = {
  recipes: 'DISH',
  kitchen: 'GEAR',
  staff: 'CATS',
  expand: 'ROOM',
};

export function catalogToastAt(
  vp: ViewportModel,
  body?: string,
): { x: number; y: number; w: number; h: number } {
  const { hudTop } = layout(vp);
  const w = Math.min(TOAST_W, Math.max(120, hudTop.w - 8));
  const h = body ? toastMetrics(body, w).h : TOAST_H;
  const below = Math.max(hudTop.y + hudTop.h, ...morningSlots(vp).map((s) => s.y + s.h)) + 8;
  return {
    x: Math.max(hudTop.x, Math.round(hudTop.x + (hudTop.w - w) / 2)),
    y: Math.max(0, Math.min(below, vp.uiH - vp.uiSafe.bottom - h - 8)),
    w,
    h,
  };
}

export type CatalogSheetOptions = {
  readonly bridge: { getState(): { phase?: string; save: { state: SimState } } };
  readonly onAction: (action: ShopAction) => void;
  readonly onClose: () => void;
};

export type CatalogSheetHandle = {
  readonly layout: CatalogLayout;
  setOpen(v: boolean): void;
  setStatus(message: string): void;
  sync(vp: ViewportModel, hudTop: Rect): void;
  destroy(): void;
};

/** Short price label for very narrow cards. */
const fit = (value: string, narrow: boolean): string =>
  narrow ? value.replace(/^Add (?=Seat|Stove)/, '').replace('Seats Full', 'Full') : value;

export function createCatalogSheet(
  scene: Phaser.Scene,
  vp: ViewportModel,
  hudTop: Rect,
  options: CatalogSheetOptions,
): CatalogSheetHandle {
  let l = catalogLayout(vp, hudTop);
  let active: CatalogTab = 'recipes';
  let page = 0;
  let open = false;
  let status = '';
  // Keep the old Shop footprint in CSS pixels across rebuilds. A different price, or even
  // the exposed part of the same price away from Shop, is usable immediately.
  let entry: Rect = l.morningEntry;
  let origin = { x: 0, y: 0 };
  let openedAt = -Infinity;
  const lastPress = [-Infinity, -Infinity, -Infinity];

  const repeated = (p: Phaser.Input.Pointer, i: number): boolean => {
    const x = p.downX / vp.effDpr;
    const y = p.downY / vp.effDpr;
    const onShop = x >= entry.x && x <= entry.x + entry.w && y >= entry.y && y <= entry.y + entry.h;
    // Compare down to the preceding release, even if the second press was held. Extend
    // the guard on every repeat so a burst cannot buy as the original timeout expires.
    if (p.downTime - openedAt < DOUBLE_TAP_MS && (onShop || isTap(x - origin.x, y - origin.y))) {
      openedAt = p.upTime;
      return true;
    }
    const again = p.downTime - lastPress[i]! < DOUBLE_TAP_MS;
    lastPress[i] = p.upTime;
    return again;
  };
  /** Everything on screen is rebuilt on each change, so skins and hit boxes always match. */
  let undo: (() => void)[] = [];

  const clear = (): void => {
    for (const fn of undo.reverse()) fn();
    undo = [];
  };

  const text = (
    id: string,
    x: number,
    y: number,
    value: string,
    parent: Rect,
    role: 'body' | 'title' = 'body',
  ): void => {
    if (!value) return;
    const label = createPixelText(scene, {
      id,
      x,
      y,
      text: value,
      role,
      color: 'ink',
      parentRect: parent,
    });
    setTextVisible(id, true);
    undo.push(() => destroyPixelText(id, label));
  };

  const panel = (skin: (typeof SLICE_SKINS)[keyof typeof SLICE_SKINS], r: Rect): void => {
    const slice = makeSlice(scene, skin, r.w, r.h).setPosition(r.x, r.y);
    undo.push(() => slice.destroy());
  };

  const button = (
    id: string,
    r: Rect,
    label: string,
    skin: (typeof SLICE_SKINS)[keyof typeof SLICE_SKINS],
    onClick: () => void,
    /** Right-hand room the skin's ruled line needs. */
    nudge = 0,
  ): BaseButtonHandle => {
    const handle = buildHandle({
      scene,
      id,
      ...r,
      skin,
      zone: 'sheet',
      group: 'catalog',
      words: 1,
      onClick,
    });
    undo.push(() => handle.destroy());
    const width = measurePixelText(label, 7).w;
    const x = r.x + Math.max(2, Math.floor((r.w - nudge - width) / 2));
    text(`${id}.label`, x, r.y + Math.floor(r.h / 2) - 4, label, r);
    return handle;
  };

  const pips = (x: number, y: number, level: number, max: number): void => {
    const g = scene.add.graphics();
    for (let i = 0; i < max; i++) {
      g.fillStyle(sliceColor('woodDark')).fillRect(x + i * 8, y, 7, 7);
      if (i >= level) g.fillStyle(sliceColor('cream')).fillRect(x + i * 8 + 1, y + 1, 5, 5);
    }
    undo.push(() => g.destroy());
  };

  const card = (i: number, c: CatalogCard): void => {
    const r = l.cards[i]!;
    panel(SLICE_SKINS.card_parchment, r);
    const stacked = l.family === 'stacked';
    const x = r.x + (stacked ? 6 : 5);
    const line = (n: number): number => r.y + (stacked ? 2 + n * 10 : 4 + n * 12);
    const room = (stacked ? l.cardCta[i]!.x - x : r.w - 6) - 1;
    let title = c.title;
    while (measurePixelText(title, 7).w > room && title.includes(' '))
      title = title.slice(title.indexOf(' ') + 1);
    text(`catalog.card.${i}.title`, x, line(0), title, r);
    text(`catalog.card.${i}.body`, x, line(1), c.stat, r);
    if (c.meter) pips(x + measurePixelText(c.stat, 7).w + 5, line(1), c.meter.level, c.meter.max);
    text(`catalog.card.${i}.info`, x, line(2), c.info, r);
    text(`catalog.card.${i}.note`, x, line(3), c.note, r);

    let press: Phaser.Input.Pointer | undefined;
    const cta = button(
      `catalog.card.${i}.cta`,
      l.cardCta[i]!,
      fit(c.price, l.narrow),
      SLICE_SKINS.btn_hero,
      () => {
        if (!press || repeated(press, i)) return;
        options.onAction(c.action);
      },
    );
    // The kit accepts only the first pointer; a second finger must not replace its times.
    cta.hitTarget.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!press?.isDown && isPrimaryButtonEvent(p)) press = p;
    });
    cta.hitTarget.on('pointerout', (p: Phaser.Input.Pointer) => {
      if (press === p) press = undefined;
    });
    cta.setState(c.enabled ? 'default' : 'disabled');
  };

  const goTo = (tab: CatalogTab, nextPage: number): void => {
    // A deliberate tab/page change ends the opening gesture, even at the same price slot.
    if (active !== tab || page !== nextPage) openedAt = -Infinity;
    active = tab;
    page = nextPage;
    status = '';
    lastPress.fill(-Infinity);
    render();
  };

  function render(): void {
    clear();
    if (!open) return;
    const state = options.bridge.getState().save.state;
    const pages = catalogPages(state, active);
    page = Math.min(page, pages - 1);
    panel(SLICE_SKINS.sheet_oak, l.sheet);
    registerCopy('catalog.sheet', 'card', 2, l.sheet);
    undo.push(() => unregisterCopy('catalog.sheet'));
    // The side and compact strips are full of tabs: only the stacked sheet has a title row.
    if (l.family === 'stacked')
      text('catalog.title', l.sheet.x + 8, l.sheet.y + 12, 'Catalogue', l.sheet, 'title');

    const close = createToolButton(scene, {
      id: 'sheet.close',
      x: l.close.x,
      y: l.close.y,
      zone: 'sheet',
      group: 'catalog',
      iconKey: 'icon/cross',
      onClick: options.onClose,
    });
    undo.push(() => close.destroy());

    CATALOG_TABS.forEach((tab, i) => {
      const r = l.tabs[i]!;
      const full = tab.toUpperCase();
      const label = measurePixelText(full, 7).w + 2 > r.w ? TAB_SHORT[tab] : full;
      const skin = SLICE_SKINS.tab_bookmark;
      const h = button(`catalog.tab.${i}`, r, label, skin, () => goTo(tab, 0), 6);
      h.container.setAlpha(tab === active ? 1 : 0.6);
    });

    catalogCards(state, active, page).forEach((c, i) => card(i, c));

    const short = l.compact || l.narrow;
    if (page > 0)
      button('catalog.page.prev', l.prev, short ? '<' : 'PREV', SLICE_SKINS.btn_cream, () =>
        goTo(active, page - 1),
      );
    if (page < pages - 1)
      button('catalog.page.next', l.next, short ? '>' : 'NEXT', SLICE_SKINS.btn_cream, () =>
        goTo(active, page + 1),
      );
    const width = measurePixelText(status, 7).w;
    // Centred on the sheet: a long welcome may be wider than the gap between the pagers,
    // and the only tab that says it has none.
    const x = l.sheet.x + Math.max(2, Math.floor((l.sheet.w - width) / 2));
    text('catalog.status', x, l.status.y, status, l.sheet);
  }

  return {
    get layout() {
      return l;
    },
    setOpen(v: boolean): void {
      if (v === open) return;
      if (v) {
        const closing = options.bridge.getState().phase === 'closing';
        const r = closing ? coasterLayout(vp).catalog : l.morningEntry;
        const scale = vp.uiZoom / vp.effDpr;
        entry = { x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale };
        const p = scene.input.activePointer;
        origin = { x: p.upX / vp.effDpr, y: p.upY / vp.effDpr };
        openedAt = Math.max(p.upTime, performance.now());
      }
      open = v;
      status = '';
      render();
    },
    setStatus(message: string): void {
      status = message;
      render();
    },
    sync(nextVp: ViewportModel, nextHudTop: Rect): void {
      vp = nextVp;
      l = catalogLayout(nextVp, nextHudTop);
      render();
    },
    destroy: clear,
  };
}
