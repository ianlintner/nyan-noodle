/**
 * G3.3 compact HUD. All telemetry is non-interactive; hud.gear is the only
 * interactive HUD target. Fits the 216x36 phone-android hudTop (<= 208 UI px).
 */
import type Phaser from 'phaser';
import { PALETTE_V2 } from '../../theme/paletteV2';
import { hexToNumber } from '../../theme/palette';
import { createToolButton, type BaseButtonHandle } from './kit/buttons';
import { SLICE_SKINS, makeSlice } from './kit/nineSlice';
import { createProgressArc } from './kit/progressArc';
import {
  createPixelText,
  setPixelTextPosition,
  destroyPixelText,
  type PixelTextColor,
} from './text';
import { setTextVisible } from './audit';
import { inlineShop, layout } from './layout/table';
import { live, MAX_REPUTATION } from '@nyan-noodle/sim';
import type { ShopTierId } from '@nyan-noodle/sim';
import type { Rect, ViewportModel } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';

type Slice = Phaser.GameObjects.NineSlice;
type Text = Phaser.GameObjects.BitmapText;

export type HudData = {
  readonly day: number;
  readonly coins: number;
  readonly reputation: number;
  readonly tick: number;
  readonly heatPct: number;
  readonly hasDay: boolean;
  readonly tierId: ShopTierId;
};
const TIER_LABEL: Readonly<Record<ShopTierId, string>> = {
  cart: 'Cart',
  stall: 'Stall',
  'small-shop': 'Shop',
  'ramen-bar': 'Bar',
  'grand-hall': 'Hall',
};

/** Read HUD telemetry from the bridge without mutating sim state. */
export function readHudData(bridge: LiveBridge): HudData {
  const state = bridge.getState();
  const day = state.day;
  // After closeDay() the settled economy is already in save.state; adding the
  // retained day's tally a second time double-counts coins and reputation.
  const unbanked = state.phase === 'service' ? day?.tally : undefined;
  return {
    day: state.save.state.clock.day,
    coins: state.save.state.economy.fishCoins + (unbanked?.coins ?? 0) + (unbanked?.tips ?? 0),
    reputation: state.save.state.economy.reputation + (unbanked?.repMilli ?? 0) / 1000,
    tick: day?.tick ?? 0,
    heatPct: day ? (day.feverTicks > 0 ? 100 : Math.floor(day.flowTenths / 10)) : 0,
    hasDay: !!day,
    tierId: state.save.state.tierId,
  };
}

export type HudOverlayHandle = {
  gear: BaseButtonHandle;
  sync(vp: ViewportModel, bridge: LiveBridge): void;
  setVisible(v: boolean): void;
  destroy(): void;
};

export type HudLayout = {
  readonly hudTop: Rect;
  readonly status: Rect;
  readonly coins: Rect;
  readonly stars: Rect;
  readonly day: Rect;
  readonly heat: Rect;
  readonly gear: Rect;
  readonly textPadX: number;
  readonly arc: { readonly x: number; readonly y: number; readonly size: number };
  readonly heatBar: { readonly x: number; readonly y: number; readonly w: number };
};

/** Pure HUD geometry. Fits narrow Large UI phones cleanly without covering gauges. */
export function hudLayout(vp: ViewportModel): HudLayout {
  const { hudTop, gearBtn: gear } = layout(vp);
  const ox = hudTop.x;
  const oy = hudTop.y;
  const chip = (x: number, w: number): Rect => ({ x, y: oy + 4, w, h: 28 });
  const span = (inlineShop(vp)?.x ?? gear.x) - ox;
  if (span >= 176) {
    const status = chip(ox + 4, 40);
    const coins = chip(ox + 46, 36);
    const stars = chip(ox + 84, 28);
    const day = chip(ox + 114, 32);
    const heat = chip(ox + 148, 24);
    return {
      hudTop,
      status,
      coins,
      stars,
      day,
      heat,
      gear,
      textPadX: 4,
      // 22 px ring box centred on the 32x28 pill (+5, +3): r=8.5 stays 4 px clear of edges.
      arc: { x: day.x + 5, y: day.y + 3, size: 22 },
      heatBar: { x: heat.x + 2, y: oy + 7, w: 20 },
    };
  }
  const gap = span >= 148 ? 2 : 1;
  // Smallest supported strip: 34 + 34 + 22 for the full labels, two 16-unit
  // nine-slices for the meters, four 1-unit gaps and two 1-unit margins.
  const tight = span < 142;
  const leftPad = tight ? 1 : span >= 152 ? 4 : 2;
  const status = chip(ox + leftPad, tight ? 34 : 35);
  const coins = chip(status.x + status.w + gap, tight ? 34 : 35);
  const stars = chip(coins.x + coins.w + gap, tight ? 22 : 23);
  const day = chip(stars.x + stars.w + gap, tight ? 16 : 24);
  const heat = chip(day.x + day.w + gap, tight ? 16 : 18);
  const arcSize = tight ? 14 : 20;
  return {
    hudTop,
    status,
    coins,
    stars,
    day,
    heat,
    gear,
    textPadX: 3,
    arc: {
      x: day.x + Math.floor((day.w - arcSize) / 2),
      y: day.y + Math.floor((day.h - arcSize) / 2),
      size: arcSize,
    },
    heatBar: { x: heat.x + 3, y: oy + 8, w: heat.w - 6 },
  };
}

const putText = (
  scene: Phaser.Scene,
  id: string,
  x: number,
  y: number,
  text: string,
  parent: Rect,
  color: PixelTextColor = 'ink',
): Text => createPixelText(scene, { id, x, y, text, role: 'body', color, parentRect: parent });

const putSlice = (scene: Phaser.Scene, r: Rect): Slice => {
  const s = makeSlice(scene, SLICE_SKINS.pill_hud, r.w, r.h);
  s.setPosition(r.x, r.y);
  return s;
};

/** Build the overlay. Stacked chips stay inside hudTop and clear hud.gear. */
export function createHudOverlay(scene: Phaser.Scene, onGear: () => void): HudOverlayHandle {
  let hl = hudLayout(scene.registry.get('v2Viewport') as ViewportModel);
  let layoutKey = `${hl.hudTop.x}|${hl.hudTop.y}|${hl.hudTop.w}|${hl.heat.x}`;
  const statusSlice = putSlice(scene, hl.status);
  const coinsSlice = putSlice(scene, hl.coins);
  const starsSlice = putSlice(scene, hl.stars);
  const daySlice = putSlice(scene, hl.day);
  const heatSlice = putSlice(scene, hl.heat);
  const status = putText(
    scene,
    'hud.status',
    hl.status.x + hl.textPadX,
    hl.hudTop.y + 6,
    'Cart',
    hl.status,
  );
  const dayText = putText(
    scene,
    'hud.day',
    hl.status.x + hl.textPadX,
    hl.hudTop.y + 17,
    'D1',
    hl.status,
  );
  const coins = putText(
    scene,
    'hud.coins',
    hl.coins.x + hl.textPadX,
    hl.hudTop.y + 12,
    '0',
    hl.coins,
  );
  const stars = putText(
    scene,
    'hud.stars',
    hl.stars.x + hl.textPadX,
    hl.hudTop.y + 12,
    '0.0',
    hl.stars,
  );
  let arcSize = hl.arc.size;
  let arc = createProgressArc(scene, {
    id: 'hud.dayClock',
    x: hl.arc.x,
    y: hl.arc.y,
    size: arcSize,
  });
  const heat = scene.add.graphics().setPosition(hl.heatBar.x, hl.heatBar.y);
  const gear = createToolButton(scene, {
    id: 'hud.gear',
    x: hl.gear.x,
    y: hl.gear.y,
    iconKey: 'icon/gear',
    zone: 'hud',
    group: 'hud',
    onClick: onGear,
  });
  let visible = true;
  let lastKey = '';

  const drawHeat = (value: number): void => {
    heat.clear();
    const lit = Math.round((Math.min(100, Math.max(0, value)) / 100) * 5);
    for (let notch = 0; notch < 5; notch++) {
      const color = notch < lit ? PALETTE_V2.lanternYellow : PALETTE_V2.woodUmber;
      heat.fillStyle(hexToNumber(color), 1);
      heat.fillRect(0, notch * 4, hl.heatBar.w, 3);
    }
  };

  const repaint = (data: HudData): void => {
    setPixelTextPosition(
      status,
      'hud.status',
      hl.status.x + hl.textPadX,
      hl.hudTop.y + 6,
      hl.status,
      TIER_LABEL[data.tierId],
      7,
    );
    const dayLabel = `D${data.day}`;
    setPixelTextPosition(
      dayText,
      'hud.day',
      hl.status.x + hl.textPadX,
      hl.hudTop.y + 17,
      hl.status,
      dayLabel,
      7,
      hl.status.w - hl.textPadX - 2,
    );
    const coinLabel = `${data.coins}`;
    setPixelTextPosition(
      coins,
      'hud.coins',
      hl.coins.x + hl.textPadX,
      hl.hudTop.y + 12,
      hl.coins,
      coinLabel,
      7,
      hl.coins.w - hl.textPadX - 2,
    );
    const starLabel = Math.min(MAX_REPUTATION, Math.round(data.reputation * 100) / 100).toFixed(1);
    setPixelTextPosition(
      stars,
      'hud.stars',
      hl.stars.x + hl.textPadX,
      hl.hudTop.y + 12,
      hl.stars,
      starLabel,
      7,
    );
    arc.setProgress(data.hasDay ? data.tick / live.DAY_TICKS : 0);
    drawHeat(data.heatPct);
  };

  repaint({ day: 1, coins: 0, reputation: 0, tick: 0, heatPct: 0, hasDay: false, tierId: 'cart' });

  return {
    gear,
    sync(vp, bridge) {
      const next = hudLayout(vp);
      const nextLayoutKey = `${next.hudTop.x}|${next.hudTop.y}|${next.hudTop.w}|${next.heat.x}`;
      if (nextLayoutKey !== layoutKey) {
        layoutKey = nextLayoutKey;
        hl = next;
        const pairs: Array<[Slice, Rect]> = [
          [statusSlice, hl.status],
          [coinsSlice, hl.coins],
          [starsSlice, hl.stars],
          [daySlice, hl.day],
          [heatSlice, hl.heat],
        ];
        for (const [s, r] of pairs) s.setPosition(r.x, r.y).setSize(r.w, r.h);
        if (hl.arc.size !== arcSize) {
          arc.destroy();
          arcSize = hl.arc.size;
          arc = createProgressArc(scene, {
            id: 'hud.dayClock',
            x: hl.arc.x,
            y: hl.arc.y,
            size: arcSize,
          });
          arc.setVisible(visible);
        } else {
          arc.setPosition(hl.arc.x, hl.arc.y);
        }
        heat.setPosition(hl.heatBar.x, hl.heatBar.y);
        gear.setPosition(hl.gear.x, hl.gear.y);
        lastKey = '';
      }
      const data = readHudData(bridge);
      const key = `${data.day}|${data.coins}|${data.reputation}|${data.tick}|${data.heatPct}|${data.tierId}`;
      if (key === lastKey) return;
      lastKey = key;
      repaint(data);
    },
    setVisible(v) {
      visible = v;
      for (const s of [statusSlice, coinsSlice, starsSlice, daySlice, heatSlice]) s.setVisible(v);
      const texts: Array<[string, Text]> = [
        ['hud.status', status],
        ['hud.day', dayText],
        ['hud.coins', coins],
        ['hud.stars', stars],
      ];
      for (const [id, t] of texts) {
        t.setVisible(v);
        setTextVisible(id, v);
      }
      arc.setVisible(v);
      heat.setVisible(v);
      gear.setVisible(v);
    },
    destroy() {
      for (const s of [statusSlice, coinsSlice, starsSlice, daySlice, heatSlice]) s.destroy();
      destroyPixelText('hud.status', status);
      destroyPixelText('hud.day', dayText);
      destroyPixelText('hud.coins', coins);
      destroyPixelText('hud.stars', stars);
      arc.destroy();
      heat.destroy();
      gear.destroy();
    },
  };
}
