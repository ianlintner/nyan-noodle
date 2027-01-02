/**
 * G3.4 morning tray: three cards up to 96x120 with tap zones matching the frames.
 * 3-across on wide screens, 2+1 centred grid on narrow ones.
 */
import type Phaser from 'phaser';
import { live } from '@nyan-noodle/sim';
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';
import { createCard, cardPadX, cardTagY, cardTextMaxWidth, CARD_W, CARD_H } from './kit/card';
import { createFitButton } from './fitButton';
import { catalogLayout, morningRowHeight } from './catalogLayout';
import { createPixelText, measurePixelText, setPixelTextPosition, destroyPixelText } from './text';
import { setTextVisible } from './audit';
import { registerTarget, setTargetBounds, setTargetVisible, unregisterTarget } from './hit';
import { attachTap } from './gesture';
import type { LiveBridge } from '../meta/liveBridge';

const deal = (
  seed: number,
  day: number,
): readonly [
  'extra-chashu' | 'cozy-broth' | 'regulars-night',
  'extra-chashu' | 'cozy-broth' | 'regulars-night',
  'extra-chashu' | 'cozy-broth' | 'regulars-night',
] => live.dealMorningSpecials(seed, day);

export type MorningSlot = Rect;

/** Pure 3-in-a-row vs 2+1 grid geometry inside the safe UI area. */
export function morningSlots(vp: ViewportModel): readonly MorningSlot[] {
  const r = layout(vp);
  // Cards start below the Shop entry, never under it: on stacked viewports the
  // entry sits inside hudTop's lower edge and would otherwise collide with row 1.
  const { morningEntry: entry, entryBeside } = catalogLayout(vp, r.hudTop);
  const under = r.hudTop.y + r.hudTop.h + 8;
  const topY = entryBeside ? under : Math.max(under, entry.y + entry.h + 8);
  const left = Math.max(r.hudTop.x, vp.uiSafe.left);
  const right = r.hudTop.x + r.hudTop.w;
  const availW = right - left;
  const centre = left + Math.floor(availW / 2);
  if (availW >= CARD_W * 3 + 16 || (vp.family === 'side' && availW >= 3 * 74 + 16)) {
    const w = Math.min(CARD_W, Math.floor((availW - 16) / 3));
    const h = Math.min(CARD_H, vp.uiH - vp.uiSafe.bottom - topY - 8);
    const x0 = centre - Math.floor((w * 3 + 16) / 2);
    return [0, 1, 2].map((i) => ({ x: x0 + i * (w + 8), y: topY, w, h }));
  }
  const narrow = availW < CARD_W * 2 + 16;
  const gap = narrow ? 6 : 8;
  const cardW = narrow ? Math.floor((availW - 8 - gap) / 2) : CARD_W;
  const x0 = centre - Math.floor((cardW * 2 + gap) / 2);
  const centered = centre - Math.floor(cardW / 2);
  const row2 = entryBeside ? Math.min(centered, entry.x - gap - cardW) : centered;
  const h = morningRowHeight(vp, topY);
  return [
    { x: x0, y: topY, w: cardW, h },
    { x: x0 + cardW + gap, y: topY, w: cardW, h },
    { x: row2, y: topY + h + 8, w: cardW, h },
  ];
}

export const LABELS: Readonly<Record<string, { title: string; body: string }>> = {
  'extra-chashu': { title: 'Chashu', body: 'Extra pork' },
  'cozy-broth': { title: 'Cozy broth', body: 'Warm bowls' },
  'regulars-night': { title: 'Regulars', body: 'Old friends' },
};

const WIDEST_TITLE_AT_7 = Math.max(
  ...Object.values(LABELS).map((l) => measurePixelText(l.title, 7).w),
);

/** Largest title cap (UI px) whose widest label clears the card's inner right accent. */
export const morningTitleCap = (cardW: number): number =>
  Math.max(7, Math.floor(((cardW - cardPadX(cardW) - 9) * 7) / WIDEST_TITLE_AT_7));

/** Largest title cap (UI px) whose widest label still fits inside a native 96px card. */
export const MORNING_TITLE_CAP = morningTitleCap(CARD_W);

export type MorningTrayHandle = {
  setVisible(v: boolean): void;
  sync(vp: ViewportModel, seed: number, day: number): void;
  destroy(): void;
};

export function createMorningTray(
  scene: Phaser.Scene,
  bridge: LiveBridge,
  onCatalog: () => void,
): MorningTrayHandle {
  const save = bridge.getState().save.state;
  let choices = deal(save.seed, save.clock.day);
  let dayAt = save.clock.day;
  const cards = [0, 1, 2].map((i) =>
    createCard(scene, {
      id: `morning.card.${i}.visual`,
      x: 0,
      y: 0,
      title: LABELS[choices[i]!]!.title,
      body: LABELS[choices[i]!]!.body,
      titleCapHeight: MORNING_TITLE_CAP,
    }),
  );
  // Small overlay labels are re-stamped on re-deal; createCard's own texts stay
  // in sync via audit's registry, so only the tap semantics need mutable state.
  const tags = [0, 1, 2].map((i) => {
    const tag = createPixelText(scene, {
      id: `morning.card.${i}.tag`,
      x: 0,
      y: 0,
      text: choices[i]!,
      role: 'body',
      color: 'ink',
      parentRect: { x: 0, y: 0, w: CARD_W, h: CARD_H },
    });
    tag.setVisible(false);
    return tag;
  });
  const zones = [0, 1, 2].map((i) => {
    const zone = scene.add.zone(0, 0, CARD_W, CARD_H).setOrigin(0, 0);
    const id = `morning.card.${i}`;
    registerTarget(scene, zone, {
      id,
      group: 'morning',
      zone: 'sheet',
      uiW: CARD_W,
      uiH: CARD_H,
      words: 2,
    });
    const detach = attachTap(zone, () => {
      bridge.startDay({ specialId: choices[i]!, weather: 'clear' });
    });
    return { zone, id, detach };
  });
  const catalog = createFitButton(scene, {
    id: 'morning.catalog',
    label: 'Shop',
    zone: 'sheet',
    group: 'morning',
    onClick: onCatalog,
  });
  let visible = false;
  let currentVp = scene.registry.get('v2Viewport') as ViewportModel;

  const place = (): void => {
    const entry = catalogLayout(currentVp, layout(currentVp).hudTop).morningEntry;
    catalog.fit(entry);
    catalog.setVisible(visible);
    const slots = morningSlots(currentVp);
    for (let i = 0; i < cards.length; i++) {
      const slot = slots[i]!;
      const label = LABELS[choices[i]!]!;
      cards[i]!.setBounds(slot, morningTitleCap(slot.w));
      const z = zones[i]!.zone;
      z.setPosition(slot.x, slot.y);
      if (z.width !== slot.w || z.height !== slot.h) {
        z.setSize(slot.w, slot.h);
        const area = z.input?.hitArea as { width?: number; height?: number } | undefined;
        if (area) {
          area.width = slot.w;
          area.height = slot.h;
        }
      }
      setTargetBounds(zones[i]!.id, slot);
      setPixelTextPosition(
        tags[i]!,
        `morning.card.${i}.tag`,
        slot.x + cardPadX(slot.w),
        slot.y + cardTagY(slot.h),
        slot,
        label.title,
        7,
        cardTextMaxWidth(slot.w),
      );
      tags[i]!.setVisible(visible);
      setTextVisible(`morning.card.${i}.tag`, visible);
      cards[i]!.setVisible(visible);
      zones[i]!.zone.setVisible(visible);
      setTargetVisible(zones[i]!.id, visible);
    }
  };
  place();

  return {
    setVisible(v) {
      visible = v;
      place();
    },
    sync(vp, seed, day) {
      const changed = vp !== currentVp || day !== dayAt;
      currentVp = vp;
      if (day !== dayAt) {
        choices = deal(seed, day);
        dayAt = day;
        cards.forEach((card, i) =>
          card.setCopy(LABELS[choices[i]!]!.title, LABELS[choices[i]!]!.body),
        );
      }
      if (changed) place();
    },
    destroy() {
      catalog.destroy();
      for (const card of cards) card.destroy();
      for (const tag of tags) destroyPixelText(`morning.card.${tags.indexOf(tag)}.tag`, tag);
      for (const z of zones) {
        z.detach();
        unregisterTarget(z.id);
        z.zone.destroy();
      }
    },
  };
}
