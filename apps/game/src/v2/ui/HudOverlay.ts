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
import { layout } from './layout/table';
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

const putText = (
  scene: Phaser.Scene,
  id: string,
  x: number,
  y: number,
  text: string,
  parent: Rect,
  color: PixelTextColor = 'ink',
): Text => createPixelText(scene, { id, x, y, text, role: 'body', color, parentRect: parent });

const putSlice = (scene: Phaser.Scene, x: number, y: number, w: number, h: number): Slice => {
  const s = makeSlice(scene, SLICE_SKINS.pill_hud, w, h);
  s.setPosition(x, y);
  return s;
};

/** Build the overlay. Stacked chips stay inside hudTop with 4 UI px margins. */
export function createHudOverlay(scene: Phaser.Scene, onGear: () => void): HudOverlayHandle {
  const initial = layout(scene.registry.get('v2Viewport') as ViewportModel);
  const origin = { x: initial.hudTop.x, y: initial.hudTop.y };
  const at = (dx: number, dy: number): { x: number; y: number } => ({
    x: origin.x + dx,
    y: origin.y + dy,
  });
  const chipRect = (dx: number, w: number): Rect => ({ ...at(dx, 4), w, h: 28 });
  const statusRect = (): Rect => chipRect(4, 40);
  const statusSlice = putSlice(scene, origin.x + 4, origin.y + 4, 40, 28);
  const coinsSlice = putSlice(scene, origin.x + 46, origin.y + 4, 36, 28);
  const starsSlice = putSlice(scene, origin.x + 84, origin.y + 4, 28, 28);
  const daySlice = putSlice(scene, origin.x + 114, origin.y + 4, 32, 28);
  const heatSlice = putSlice(scene, origin.x + 148, origin.y + 4, 24, 28);
  const status = putText(scene, 'hud.status', origin.x + 8, origin.y + 6, 'Cart', statusRect());
  const dayText = putText(scene, 'hud.day', origin.x + 8, origin.y + 18, 'D1', statusRect());
  const coins = putText(scene, 'hud.coins', origin.x + 50, origin.y + 12, '0', chipRect(46, 36));
  const stars = putText(scene, 'hud.stars', origin.x + 88, origin.y + 12, '0.0', chipRect(84, 28));
  // The day pill is 32x28 at (+114, +4). A 22 px ring box centred on the pill
  // (origin + 119, origin + 7) with a 3 px stroke at r=8.5 spans 8..27.5 from
  // the pill top: 4 px clear of every pill edge, stroke never touches it.
  const ARC = { dx: 5, dy: 3, size: 22 };
  const arc = createProgressArc(scene, {
    id: 'hud.dayClock',
    x: origin.x + 114 + ARC.dx,
    y: origin.y + 4 + ARC.dy,
    size: ARC.size,
  });
  const heat = scene.add.graphics().setPosition(origin.x + 150, origin.y + 7);
  const gear = createToolButton(scene, {
    id: 'hud.gear',
    x: initial.gearBtn.x,
    y: initial.gearBtn.y,
    iconKey: 'icon/gear',
    zone: 'hud',
    group: 'hud',
    onClick: onGear,
  });
  let lastKey = '';

  const drawHeat = (value: number): void => {
    heat.clear();
    const lit = Math.round((Math.min(100, Math.max(0, value)) / 100) * 5);
    for (let notch = 0; notch < 5; notch++) {
      const color = notch < lit ? PALETTE_V2.lanternYellow : PALETTE_V2.woodUmber;
      heat.fillStyle(hexToNumber(color), 1);
      heat.fillRect(0, notch * 4, 20, 3);
    }
  };

  const repaint = (data: HudData): void => {
    setPixelTextPosition(
      status,
      'hud.status',
      origin.x + 8,
      origin.y + 6,
      statusRect(),
      TIER_LABEL[data.tierId],
      7,
    );
    const dayLabel = `D${data.day}`;
    setPixelTextPosition(
      dayText,
      'hud.day',
      origin.x + 8,
      origin.y + 18,
      statusRect(),
      dayLabel,
      7,
    );
    const coinLabel = `${data.coins}`;
    setPixelTextPosition(
      coins,
      'hud.coins',
      origin.x + 50,
      origin.y + 12,
      chipRect(46, 36),
      coinLabel,
      7,
    );
    const starLabel = Math.min(MAX_REPUTATION, Math.round(data.reputation * 100) / 100).toFixed(1);
    setPixelTextPosition(
      stars,
      'hud.stars',
      origin.x + 88,
      origin.y + 12,
      chipRect(84, 28),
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
      const top = layout(vp).hudTop;
      if (top.x !== origin.x || top.y !== origin.y) {
        const dx = top.x - origin.x;
        const dy = top.y - origin.y;
        for (const s of [statusSlice, coinsSlice, starsSlice, daySlice, heatSlice])
          s.setPosition(s.x + dx, s.y + dy);
        origin.x = top.x;
        origin.y = top.y;
        arc.setPosition(origin.x + 114 + ARC.dx, origin.y + 4 + ARC.dy);
        heat.setPosition(origin.x + 150, origin.y + 7);
        gear.setPosition(layout(vp).gearBtn.x, layout(vp).gearBtn.y);
      }
      const data = readHudData(bridge);
      const key = `${data.day}|${data.coins}|${data.reputation}|${data.tick}|${data.heatPct}|${data.tierId}`;
      if (key === lastKey) return;
      lastKey = key;
      repaint(data);
    },
    setVisible(v) {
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
