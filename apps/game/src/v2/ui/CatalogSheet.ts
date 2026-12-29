/** NN-G4.4 self-contained tabbed catalogue sheet; no kit/sheet.ts or kit/tabs.ts. */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { buildHandle, createToolButton, type BaseButtonHandle } from './kit/buttons';
import { SLICE_SKINS, makeSlice } from './kit/nineSlice';
import { createPixelText, destroyPixelText, measurePixelText } from './text';
import { registerCopy, setCopyVisible, unregisterCopy } from './audit';
import { setTargetBounds } from './hit';
import { layout } from './layout/table';
import { morningSlots } from './MorningTray';
import { TOAST_H, TOAST_W } from './kit/toast';
export function catalogToastAt(vp: ViewportModel): { x: number; y: number } {
  const { hudTop } = layout(vp);
  const below = Math.max(hudTop.y + hudTop.h, ...morningSlots(vp).map((s) => s.y + s.h)) + 8;
  return {
    x: Math.round(hudTop.x + (hudTop.w - TOAST_W) / 2),
    y: Math.max(0, Math.min(below, vp.uiH - vp.uiSafe.bottom - TOAST_H - 8)),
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
const pips = (level: number, max: number): string =>
  `${'●'.repeat(level)}${'○'.repeat(max - level)}`;
type Card = { title: string; body: string; price: string; action: ShopAction; enabled: boolean };
const card = (
  title: string,
  body: string,
  price: string,
  action: ShopAction,
  enabled: boolean,
): Card => ({
  title,
  body,
  price,
  action,
  enabled,
});
export function catalogCards(state: SimState, tab: CatalogTab, page: number) {
  const stars = state.economy.reputation;
  if (tab === 'recipes')
    return Object.values(RECIPES)
      .slice(0, 3)
      .map((r: (typeof RECIPES)[keyof typeof RECIPES]) => {
        const level = state.mastery[r.id] ?? 0;
        const owned = state.unlockedRecipes.includes(r.id);
        return card(
          r.name,
          `L${level} ${pips(level, MASTERY_MAX)}`,
          owned
            ? level >= MASTERY_MAX
              ? 'MAX'
              : `${masteryCost(level)}c`
            : `${unlockCost(r.id)}c`,
          { kind: owned ? 'train-mastery' : 'unlock-recipe', recipe: r.id },
          owned ? level < MASTERY_MAX : stars >= 1,
        );
      });
  if (tab === 'kitchen')
    return EQUIPMENT.slice(0, 3).map((e) => {
      const level = state.equipment[e.id] ?? 0;
      return card(
        e.name.split(' ')[0]!,
        `L${level} ${pips(level, 3)}`,
        level >= e.maxLevel ? 'MAX' : `${e.costs[level] ?? 0}c`,
        { kind: 'buy-equipment', equipment: e.id },
        level < e.maxLevel && stars >= (e.stars[level] ?? 99),
      );
    });
  if (tab === 'staff') {
    const hired = state.staff.roster
      .slice(page * 3, page * 3 + 3)
      .map((s) =>
        card(
          s.name,
          `L${s.level} ${pips(s.level, 5)}`,
          s.level >= 5 ? 'MAX' : `${staffLevelCost(s.level)}c`,
          { kind: 'level-staff', staffId: s.id },
          s.level < 5,
        ),
      );
    const next = STAFF_NAMES[state.staff.roster.length];
    if (next && hired.length < 3)
      hired.push(
        card(next, 'Hire a cat', `${STAFF_HIRE_COST}c`, { kind: 'hire-staff' }, stars >= 1),
      );
    return hired;
  }
  const info = upgradeInfo(state);
  const seat = seatPurchase(state);
  const cards: Card[] = [
    card(
      info ? getTier(info.tierId).name : 'Grand Hall',
      info ? `${getTier(state.tierId).seats}->${getTier(info.tierId).seats} seats` : 'MAX',
      info ? `${info.cost}c ${info.reputation}★` : 'MAX',
      { kind: 'upgrade-tier', info: info! },
      !!info && stars >= info.reputation,
    ),
  ];
  // Always show the seats card (disabled when unaffordable or at capacity) so
  // the price stays visible instead of the card vanishing.
  cards.push(
    card('Add Seats', 'More stools', seat.label, { kind: 'furnish-seats' }, seat.available),
  );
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
  const mkLabel = (id: string, nr: Rect, value: string): Text =>
    createPixelText(scene, {
      id,
      x: nr.x + Math.max(2, Math.floor((nr.w - measurePixelText(value, 7).w) / 2)),
      y: nr.y + Math.floor(nr.h / 2) - 4,
      text: value,
      role: 'body',
      parentRect: nr,
      capHeightUi: 7,
    });
  let text = mkLabel(`${id}.label`, r, label);
  const base = h.setVisible.bind(h);
  h.setVisible = (v: boolean) => {
    shown = v;
    base(v);
    text.setVisible(v);
  };
  Object.defineProperty(h, 'visible', { get: () => shown });
  h.relabel = (nr: Rect, value: string) => {
    destroyPixelText(`${id}.label`, text);
    text = mkLabel(`${id}.label`, nr, value);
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
  let active: CatalogTab = 'recipes',
    page = 0,
    open = false;
  let status = '',
    busy = false,
    dirty = true;
  const actions: (ShopAction | undefined)[] = [undefined, undefined, undefined];
  const title = createPixelText(scene, {
    id: 'catalog.title',
    x: l.sheet.x + 8,
    y: l.sheet.y + 12,
    text: 'Catalogue',
    role: 'title',
    parentRect: l.sheet,
  });
  registerCopy('catalog.sheet', 'card', 2, l.sheet);
  widgets.push({
    setVisible: (v) => (title.setVisible(v), setCopyVisible('catalog.sheet', v)),
    destroy: () => (destroyPixelText('catalog.title', title), unregisterCopy('catalog.sheet')),
  });
  const close = createToolButton(scene, {
    id: 'sheet.close',
    x: l.close.x,
    y: l.close.y,
    zone: 'sheet',
    group: 'catalog',
    iconKey: 'icon/cross',
    onClick: options.onClose,
  });
  widgets.push(close);
  const pager = (id: string, label: string, r: Rect, fn: () => void): Labeled =>
    button(scene, r, id, label, SLICE_SKINS.btn_cream, fn, 'catalog');
  const tabs = CATALOG_TABS.map((tab, i) =>
    button(
      scene,
      l.tabs[i]!,
      `catalog.tab.${i}`,
      tab.toUpperCase(),
      SLICE_SKINS.tab_bookmark,
      () => {
        active = tab;
        page = 0;
        dirty = true;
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
  const prev = pager('catalog.page.prev', 'PREV', l.prev, () => {
    page = Math.max(0, page - 1);
    dirty = true;
    render();
  });
  const next = pager('catalog.page.next', 'NEXT', l.next, () => {
    page += 1;
    dirty = true;
    render();
  });
  widgets.push(prev, next);
  const cards: Phaser.GameObjects.NineSlice[] = l.cards.map((r) =>
    makeSlice(scene, SLICE_SKINS.card_parchment, r.w, r.h).setPosition(r.x, r.y).setVisible(false),
  );
  // Cards are added after the CTAs; bring CTA visuals back on top of parchment.
  ctas.forEach((c) => scene.children.bringToTop(c.container));
  const statuses: Text[] = [];
  const cardTitles: Text[] = [];
  const cardCopies: Text[] = [];
  const setText = (
    arr: Text[],
    i: number,
    id: string,
    x: number,
    y: number,
    value: string,
    r: Rect,
  ): void => {
    if (arr[i]) destroyPixelText(id, arr[i]!);
    arr[i] = createPixelText(scene, {
      id,
      x,
      y,
      text: value,
      role: 'body',
      color: 'ink',
      parentRect: r,
      capHeightUi: 7,
    });
    arr[i]!.setVisible(open);
  };
  function render(): void {
    dirty = false;
    const state = options.bridge.getState().save.state;
    const shown = catalogCards(state, active, page);
    for (let i = 0; i < 3; i++) {
      const r = l.cards[i]!;
      const c = shown[i];
      cards[i]!.setPosition(r.x, r.y);
      cards[i]!.setVisible(open && !!c);
      setText(cardTitles, i, `catalog.card.${i}.title`, r.x + 6, r.y + 4, c?.title ?? '', r);
      setText(cardCopies, i, `catalog.card.${i}.body`, r.x + 6, r.y + 20, c?.body ?? '', r);
      actions[i] = c?.action;
      place(ctas[i]!, l.cardCta[i]!);
      ctas[i]!.relabel(l.cardCta[i]!, c?.price ?? 'BUY');
      ctas[i]!.setVisible(open && !!c);
      ctas[i]!.setState(c?.enabled ? 'default' : 'disabled');
    }
    setText(
      statuses,
      0,
      'catalog.status',
      l.sheet.x + 6,
      l.sheet.y + l.sheet.h - 20,
      status,
      l.sheet,
    );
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
      dirty = true;
      if (v) render();
    },
    setStatus(message: string): void {
      status = message;
      dirty = true;
      if (open) render();
    },
    refresh(): void {
      if (open && dirty) render();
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
        t.relabel(l.tabs[i]!, CATALOG_TABS[i]!.toUpperCase());
      });
      place(prev, l.prev);
      place(next, l.next);
      title.setVisible(open);
      dirty = true;
      render();
    },
    destroy(): void {
      widgets.forEach((w) => w.destroy());
      const slots: [Text[], (i: number) => string][] = [
        [statuses, () => 'catalog.status'],
        [cardTitles, (i) => `catalog.card.${i}.title`],
        [cardCopies, (i) => `catalog.card.${i}.body`],
      ];
      slots.forEach(([a, idFor]) => a.forEach((t, i) => destroyPixelText(idFor(i), t)));
      cards.forEach((c) => c.destroy());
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
