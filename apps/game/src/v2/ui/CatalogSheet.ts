/** NN-G4.4 self-contained tabbed catalogue sheet; no kit/sheet.ts or kit/tabs.ts. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { buildHandle, createToolButton, type BaseButtonHandle } from './kit/buttons';
import { SLICE_SKINS, makeSlice } from './kit/nineSlice';
import { createPixelText, destroyPixelText } from './text';
import { registerCopy, setCopyVisible, unregisterCopy } from './audit';
import { setTargetBounds } from './hit';
import { layout } from './layout/table';
import { morningSlots } from './MorningTray';
import { TOAST_H, TOAST_W } from './kit/toast';
export function catalogToastAt(vp: ViewportModel): { x: number; y: number } {
  const { hudTop } = layout(vp);
  const below = Math.max(hudTop.y + hudTop.h, ...morningSlots(vp).map((s) => s.y + s.h)) + 8;
  const lowest = vp.uiH - vp.uiSafe.bottom - TOAST_H - 8;
  return {
    x: Math.round(hudTop.x + (hudTop.w - TOAST_W) / 2),
    y: Math.max(0, Math.min(below, lowest)),
  };
}
import { catalogLayout, CATALOG_TABS, type CatalogLayout, type CatalogTab } from './catalogLayout';
import {
  EQUIPMENT,
  MASTERY_MAX,
  RECIPES,
  RECIPE_UNLOCKS,
  STAFF_HIRE_COST,
  STAFF_NAMES,
  getTier,
  masteryCost,
  staffLevelCost,
  upgradeInfo,
} from '@nyan-noodle/sim';
import type { SimState } from '@nyan-noodle/sim';
import { seatPurchase, type ShopAction } from '../meta/shopActions';
export type CatalogSheetOptions = {
  readonly bridge: {
    getState(): { save: { state: SimState } };
    commitShopState(s: SimState, meta?: { tierUpgraded?: boolean }): boolean;
  };
  readonly onAction: (action: ShopAction) => void;
  readonly onToast: (message: string) => void;
  readonly onClose: () => void;
};
type Widget = { setVisible(v: boolean): void; destroy(): void };
type Text = ReturnType<typeof createPixelText>;
type Labeled = BaseButtonHandle & { relabel(r: Rect, value: string): void; visible: boolean };
/** Sim-owned unlock prices; no hard-coded economy values in the sheet. */
const unlockCost = (id: keyof typeof RECIPES): number => RECIPE_UNLOCKS[id]?.cost ?? 0;
/** Pure card titles/bodies/pips/prices for a tab page, shared with tests. */
export function catalogCards(state: SimState, tab: CatalogTab, page: number) {
  const stars = state.economy.reputation;
  if (tab === 'recipes')
    return Object.values(RECIPES)
      .slice(0, 3)
      .map((r) => {
        const level = state.mastery[r.id] ?? 0;
        const owned = state.unlockedRecipes.includes(r.id);
        return {
          title: r.name,
          body: `L${level} ${'●'.repeat(level)}${'○'.repeat(MASTERY_MAX - level)}`,
          price: owned
            ? level >= MASTERY_MAX
              ? 'MAX'
              : `${masteryCost(level)}c`
            : `${unlockCost(r.id)}c`,
          action: { kind: owned ? 'train-mastery' : 'unlock-recipe', recipe: r.id } as ShopAction,
          enabled: owned ? level < MASTERY_MAX : stars >= 1,
        };
      });
  if (tab === 'kitchen')
    return EQUIPMENT.slice(0, 3).map((e) => {
      const level = state.equipment[e.id] ?? 0;
      return {
        title: e.name.split(' ')[0]!,
        body: `L${level} ${'●'.repeat(level)}${'○'.repeat(3 - level)}`,
        price: level >= e.maxLevel ? 'MAX' : `${e.costs[level] ?? 0}c`,
        action: { kind: 'buy-equipment', equipment: e.id } as ShopAction,
        enabled: level < e.maxLevel && stars >= (e.stars[level] ?? 99),
      };
    });
  if (tab === 'staff') {
    const hired = state.staff.roster.slice(page * 3, page * 3 + 3).map((s) => ({
      title: s.name,
      body: `L${s.level} ${'●'.repeat(s.level)}${'○'.repeat(5 - s.level)}`,
      price: s.level >= 5 ? 'MAX' : `${staffLevelCost(s.level)}c`,
      action: { kind: 'level-staff', staffId: s.id } as ShopAction,
      enabled: s.level < 5,
    }));
    const next = STAFF_NAMES[state.staff.roster.length];
    if (next && hired.length < 3)
      hired.push({
        title: next,
        body: 'Hire a cat',
        price: `${STAFF_HIRE_COST}c`,
        action: { kind: 'hire-staff' },
        enabled: stars >= 1,
      });
    return hired;
  }
  const info = upgradeInfo(state);
  const seat = seatPurchase(state);
  const cards = [
    {
      title: info ? getTier(info.tierId).name : 'Grand Hall',
      body: info ? `${getTier(state.tierId).seats}->${getTier(info.tierId).seats} seats` : 'MAX',
      price: info ? `${info.cost}c ${info.reputation}★` : 'MAX',
      action: { kind: 'upgrade-tier', info: info! } as ShopAction,
      enabled: !!info && stars >= info.reputation,
    },
  ];
  if (seat.available || seat.label === 'Seats Full')
    cards.push({
      title: 'Add Seats',
      body: 'More stools',
      price: seat.label,
      action: { kind: 'furnish-seats' },
      enabled: seat.available,
    });
  return cards;
}

const button = (
  scene: Phaser.Scene,
  r: Rect,
  id: string,
  label: string,
  skin: (typeof SLICE_SKINS)[keyof typeof SLICE_SKINS],
  onClick: () => void,
  group: string,
): Labeled => {
  const h = buildHandle({
    scene,
    id,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    skin,
    zone: 'sheet',
    group,
    words: 1,
    onClick,
  }) as Labeled;
  let shown = true;
  let text = createPixelText(scene, {
    id: `${id}.label`,
    x: r.x + 4,
    y: r.y + Math.floor(r.h / 2) - 4,
    text: label,
    role: 'body',
    color: 'ink',
    parentRect: r,
    capHeightUi: 7,
  });
  const base = h.setVisible.bind(h);
  h.setVisible = (v: boolean) => {
    shown = v;
    base(v);
    text.setVisible(v);
  };
  Object.defineProperty(h, 'visible', { get: () => shown });
  h.relabel = (nr: Rect, value: string) => {
    destroyPixelText(`${id}.label`, text);
    text = createPixelText(scene, {
      id: `${id}.label`,
      x: nr.x + 4,
      y: nr.y + Math.floor(nr.h / 2) - 4,
      text: value,
      role: 'body',
      color: 'ink',
      parentRect: nr,
      capHeightUi: 7,
    });
    text.setVisible(shown);
  };
  return h;
};
/** Move a handle and its audit bounds together, including family-dependent sizes. */
const place = (h: BaseButtonHandle, r: Rect): void => {
  h.setPosition(r.x, r.y);
  setTargetBounds((h as unknown as { id: string }).id, r);
};
export function createCatalogSheet(
  scene: Phaser.Scene,
  vp: ViewportModel,
  hudTop: Rect,
  options: CatalogSheetOptions,
): CatalogSheetHandle {
  let l = catalogLayout(vp, hudTop);
  const container = scene.add.container(l.sheet.x, l.sheet.y);
  const bg = makeSlice(scene, SLICE_SKINS.sheet_oak, l.sheet.w, l.sheet.h);
  container.add(bg);
  const widgets: Widget[] = [];
  let active: CatalogTab = 'recipes';
  let page = 0;
  let open = false;
  let status = '';
  let busy = false;
  const actions: (ShopAction | undefined)[] = [undefined, undefined, undefined];
  const title = createPixelText(scene, {
    id: 'catalog.title',
    x: l.sheet.x + 8,
    y: l.sheet.y + 12,
    text: 'Catalogue',
    role: 'title',
    color: 'ink',
    parentRect: l.sheet,
  });
  registerCopy('catalog.sheet', 'card', 2, l.sheet);
  widgets.push({
    setVisible: (v) => {
      title.setVisible(v);
      setCopyVisible('catalog.sheet', v);
    },
    destroy: () => {
      destroyPixelText('catalog.title', title);
      unregisterCopy('catalog.sheet');
    },
  });
  const close = createToolButton(scene, {
    id: 'sheet.close',
    x: l.close.x,
    y: l.close.y,
    zone: 'sheet',
    group: 'catalog',
    onClick: options.onClose,
  });
  widgets.push(close);
  const tabs = CATALOG_TABS.map((tab, i) =>
    button(
      scene,
      l.tabs[i]!,
      `catalog.tab.${i}`,
      tab.slice(0, 4).toUpperCase(),
      SLICE_SKINS.tab_bookmark,
      () => {
        active = tab;
        page = 0;
        render();
      },
      'catalog',
    ),
  );
  widgets.push(...tabs);
  const ctas = l.cardCta.map((r, i) =>
    button(
      scene,
      r,
      `catalog.card.${i}.cta`,
      'BUY',
      SLICE_SKINS.btn_hero,
      () => {
        const action = actions[i];
        if (!action || busy) return;
        busy = true;
        try {
          options.onAction(action);
        } finally {
          busy = false;
        }
        render();
      },
      'catalog',
    ),
  );
  widgets.push(...ctas);
  const prev = button(
    scene,
    l.prev,
    'catalog.page.prev',
    'PREV',
    SLICE_SKINS.btn_cream,
    () => {
      page = Math.max(0, page - 1);
      render();
    },
    'catalog',
  );
  const next = button(
    scene,
    l.next,
    'catalog.page.next',
    'NEXT',
    SLICE_SKINS.btn_cream,
    () => {
      page += 1;
      render();
    },
    'catalog',
  );
  widgets.push(prev, next);
  const cards: Phaser.GameObjects.NineSlice[] = l.cards.map((r) =>
    makeSlice(scene, SLICE_SKINS.card_parchment, r.w, r.h).setPosition(r.x, r.y).setVisible(false),
  );
  const statuses: Text[] = [];
  const cardTitles: Text[] = [];
  const cardCopies: Text[] = [];
  const setText = (arr: Text[], id: string, x: number, y: number, value: string, r: Rect): void => {
    const old = arr.find((t) => t.name === id);
    if (old) destroyPixelText(id, old);
    const fresh = createPixelText(scene, {
      id,
      x,
      y,
      text: value,
      role: 'body',
      color: 'ink',
      parentRect: r,
      capHeightUi: 7,
    });
    const idx = arr.findIndex((t) => t.name === id);
    if (idx >= 0) arr[idx] = fresh;
    else arr.push(fresh);
    fresh.setVisible(open);
  };
  function render(): void {
    const state = options.bridge.getState().save.state;
    const shown = catalogCards(state, active, page);
    for (let i = 0; i < 3; i++) {
      const r = l.cards[i]!;
      const c = shown[i];
      cards[i]!.setPosition(r.x, r.y);
      cards[i]!.setVisible(open && !!c);
      setText(cardTitles, `catalog.card.${i}.title`, r.x + 6, r.y + 4, c?.title ?? '', r);
      setText(cardCopies, `catalog.card.${i}.body`, r.x + 6, r.y + 20, c?.body ?? '', r);
      actions[i] = c?.action;
      place(ctas[i]!, l.cardCta[i]!);
      ctas[i]!.relabel(l.cardCta[i]!, c?.price ?? 'BUY');
      ctas[i]!.setVisible(open && !!c);
      ctas[i]!.setState(c?.enabled ? 'default' : 'disabled');
    }
    setText(statuses, 'catalog.status', l.sheet.x + 6, l.sheet.y + l.sheet.h - 20, status, l.sheet);
    tabs.forEach((t, i) => t.container.setAlpha(CATALOG_TABS[i] === active ? 1 : 0.8));
    const more = catalogCards(state, active, page + 1).length > 0;
    prev.setVisible(open && page > 0);
    next.setVisible(open && more);
  }

  const handle: CatalogSheetHandle = {
    layout: l,
    setOpen(v: boolean): void {
      open = v;
      container.setVisible(v);
      for (const w of widgets) w.setVisible(v);
      for (const a of [statuses, cardTitles, cardCopies]) for (const t of a) t.setVisible(v);
      if (v) render();
    },
    setStatus(message: string): void {
      status = message;
      if (open) render();
    },
    refresh(): void {
      if (open) render();
    },
    sync(nextVp: ViewportModel, nextHudTop: Rect): void {
      l = catalogLayout(nextVp, nextHudTop);
      container.setPosition(l.sheet.x, l.sheet.y);
      bg.setDisplaySize(l.sheet.w, l.sheet.h);
      registerCopy('catalog.sheet', 'card', 2, l.sheet);
      (handle as { layout: CatalogLayout }).layout = l;
      place(close, l.close);
      tabs.forEach((t, i) => {
        place(t, l.tabs[i]!);
        t.relabel(l.tabs[i]!, CATALOG_TABS[i]!.slice(0, 4).toUpperCase());
      });
      place(prev, l.prev);
      place(next, l.next);
      title.setVisible(open);
      if (open) render();
    },
    destroy(): void {
      for (const w of widgets) w.destroy();
      for (const a of [statuses, cardTitles, cardCopies])
        for (const t of a) destroyPixelText(t.name, t);
      for (const c of cards) c.destroy();
      container.destroy();
    },
  };
  render();
  handle.setOpen(false);
  return handle;
}

export type CatalogSheetHandle = {
  readonly layout: CatalogLayout;
  setOpen(v: boolean): void;
  setStatus(message: string): void;
  refresh(): void;
  sync(vp: ViewportModel, hudTop: Rect): void;
  destroy(): void;
};
