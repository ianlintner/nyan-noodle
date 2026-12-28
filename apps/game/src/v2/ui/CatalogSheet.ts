/** NN-G4.4 self-contained tabbed catalogue sheet; no kit/sheet.ts or kit/tabs.ts. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { buildHandle, createToolButton, type BaseButtonHandle } from './kit/buttons';
import { SLICE_SKINS, makeSlice } from './kit/nineSlice';
import { createPixelText, destroyPixelText } from './text';
import { registerCopy, setCopyVisible, unregisterCopy } from './audit';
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
          price: owned ? (level >= MASTERY_MAX ? 'MAX' : `${masteryCost(level)}c`) : '60c',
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
): BaseButtonHandle => {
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
  });
  const text = createPixelText(scene, {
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
  const destroy = h.destroy.bind(h);
  h.setVisible = (v: boolean) => {
    base(v);
    text.setVisible(v);
  };
  h.destroy = () => {
    destroyPixelText(`${id}.label`, text);
    destroy();
  };
  return h;
};

/** Build the sheet at final viewport coordinates; no later repositioning. */
export function createCatalogSheet(
  scene: Phaser.Scene,
  vp: ViewportModel,
  hudTop: Rect,
  options: CatalogSheetOptions,
): CatalogSheetHandle {
  const l: CatalogLayout = catalogLayout(vp, hudTop);
  const rect = l.sheet;
  const container = scene.add.container(rect.x, rect.y);
  const bg = makeSlice(scene, SLICE_SKINS.sheet_oak, rect.w, rect.h);
  container.add(bg);
  const widgets: Widget[] = [];
  let active: CatalogTab = 'recipes';
  let page = 0;
  let open = false;

  const title = createPixelText(scene, {
    id: 'catalog.title',
    x: rect.x + 8,
    y: rect.y + 12,
    text: 'Catalogue',
    role: 'title',
    color: 'ink',
    parentRect: rect,
  });
  registerCopy('catalog.sheet', 'card', 2, rect);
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
  const tabs: BaseButtonHandle[] = CATALOG_TABS.map((tab, i) =>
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
  const ctas: BaseButtonHandle[] = l.cardCta.map((r, i) =>
    button(scene, r, `catalog.card.${i}.cta`, 'BUY', SLICE_SKINS.btn_hero, () => {}, 'catalog'),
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
  const statuses: ReturnType<typeof createPixelText>[] = [];
  const cardTitles: ReturnType<typeof createPixelText>[] = [];
  const cardCopies: ReturnType<typeof createPixelText>[] = [];
  let status = '';

  const setText = (
    arr: ReturnType<typeof createPixelText>[],
    id: string,
    x: number,
    y: number,
    value: string,
    r: Rect,
    cap = 7,
  ): void => {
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
      capHeightUi: cap,
    });
    arr.push(fresh);
    fresh.setVisible(open);
  };
  function render(): void {
    const state = options.bridge.getState().save.state;
    const cards = catalogCards(state, active, page);
    for (let i = 0; i < 3; i++) {
      const r = l.cards[i]!;
      const c = cards[i];
      const cr = makeSlice(scene, SLICE_SKINS.card_parchment, r.w, r.h).setVisible(open);
      cr.setPosition(r.x, r.y);
      setText(cardTitles, `catalog.card.${i}.title`, r.x + 6, r.y + 4, c?.title ?? '', r);
      setText(cardCopies, `catalog.card.${i}.body`, r.x + 6, r.y + 20, c?.body ?? '', r);
      const cta = ctas[i]!;
      cta.setVisible(open && !!c);
      cta.setState(c && c.enabled ? 'default' : 'disabled');
      (cta.hitTarget as unknown as { off: (e: string, fn: () => void) => void }).off?.(
        'pointerup',
        () => {},
      );
      if (c?.enabled)
        cta.hitTarget.on('pointerup', () => {
          options.onAction(c.action);
          render();
        });
    }
    setText(statuses, 'catalog.status', l.sheet.x + 6, l.sheet.y + rect.h - 20, status, rect);
    tabs.forEach((t, i) => {
      t.container.setAlpha(CATALOG_TABS[i] === active ? 1 : 0.8);
    });
    const many = catalogCards(state, active, page + 1).length > 0;
    prev.setVisible(open && page > 0);
    next.setVisible(open && many);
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
    destroy(): void {
      for (const w of widgets) w.destroy();
      for (const a of [statuses, cardTitles, cardCopies])
        for (const t of a) destroyPixelText(t.name, t);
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
  destroy(): void;
};
