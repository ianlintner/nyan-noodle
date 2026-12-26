/**
 * G3.3 counter dock: 32x32 UI px action buttons with pot hold, basket tap,
 * topping-only controls and conditional serve/sweep/event buttons.
 */
import type Phaser from 'phaser';
import { createToolButton, type BaseButtonHandle } from './kit/buttons';
import { attachHold, attachTap, HOLD_TRIGGER_MS } from './gesture';
import { createPixelText, setPixelTextPosition, destroyPixelText } from './text';
import { setTextVisible } from './audit';
import { setTargetVisible } from './hit';
import {
  allCounterSlots,
  layoutCounter,
  type CounterLayoutOpts,
  type CounterSlot,
  type CounterSlotId,
  type CounterSlots,
} from './counterLayout';
import type { Rect } from '../boot/viewport';
import type { LiveBridge } from '../meta/liveBridge';
import { audio } from '../../audio/manager';
import { hexToNumber } from '../../theme/palette';
import { PALETTE_V2 } from '../../theme/paletteV2';

type Command = Parameters<LiveBridge['enqueue']>[0];
type LiveDay = ReturnType<LiveBridge['getState']>['day'];

const LABELS: Partial<Record<CounterSlotId, string>> = {
  'counter.pot': 'POT',
  'counter.serve': 'GO',
  'counter.basket': 'NDL',
  'counter.sweep': 'CLN',
  'counter.event': 'EVT',
};
const TOP_LABELS: Readonly<Record<string, string>> = {
  chashu: 'PORK',
  egg: 'EGG',
  nori: 'NORI',
  scallion: 'SCAL',
  menma: 'MEN',
  corn: 'CORN',
};

/** Pure gesture thresholds: hold >= 220 ms, basket sweep over 2400 ms. */
export const BASKET_SWEEP_MS = 2400;
export const isLadleHold = (elapsedMs: number): boolean => elapsedMs >= HOLD_TRIGGER_MS;
/** pointerout cancels a live drag-out; the release out that follows pointerup
 * is not a cancellation (touch release emits pointerout after pointerup). */
export const ladleCommitEvent = (
  event: 'up' | 'out',
  pointer?: { readonly isDown?: boolean; readonly wasTouch?: boolean },
): 'commit' | 'cancel' | 'ignore' => {
  if (event === 'up') return 'commit';
  // A genuine drag-out happens while the pointer is still down. On touch/mouse
  // release Phaser emits pointerout with isDown=false after pointerup; the
  // gesture has already been handled by then, so it must be ignored.
  return pointer && pointer.isDown === false ? 'ignore' : 'cancel';
};
export const verbSfx = (id: CounterSlotId): 'boil' | 'sizzle' | 'topping' | 'serveOk' | 'click' =>
  id === 'counter.pot'
    ? 'boil'
    : id === 'counter.serve'
      ? 'serveOk'
      : id === 'counter.basket'
        ? 'sizzle'
        : id === 'counter.sweep' || id === 'counter.event'
          ? 'click'
          : 'topping';
export const basketCursor = (elapsedMs: number): number => {
  const t = ((elapsedMs % BASKET_SWEEP_MS) + BASKET_SWEEP_MS) % BASKET_SWEEP_MS;
  const half = BASKET_SWEEP_MS / 2;
  return t <= half ? (t / half) * 1000 : ((BASKET_SWEEP_MS - t) / half) * 1000;
};

type Widget = {
  handle: BaseButtonHandle;
  label: Phaser.GameObjects.BitmapText;
  slot: CounterSlot;
  detach: (() => void) | null;
};

export type CounterDockHandle = {
  sync(opts: CounterLayoutOpts, day: LiveDay | null): void;
  setVisible(v: boolean): void;
  onViewportChange(dock: Rect): void;
  /** Drawn + hit-target visibility of one widget id (debug hook for e2e). */
  isShown(id: string): boolean;
  destroy(): void;
};

/** Build every possible slot once; visibility follows the pure layout each sync. */
export function createCounterDock(
  scene: Phaser.Scene,
  bridge: LiveBridge,
  dock: Rect,
): CounterDockHandle {
  const widgets = new Map<CounterSlotId, Widget>();
  let slots: CounterSlots = { row1: [], row2: [] };
  let visible = true;
  let activeIds = new Set<CounterSlotId>();
  let basketDownAt = 0;

  // The stacked-phone dock is 40% of the screen. A code-drawn bowl fills the
  // lower half with existing palette colours (no new generated art). It is
  // scenery, kept painted on title/closing in portrait so the strip above Play
  // is never a blank gap.
  const art = scene.add.graphics().setPosition(dock.x, dock.y);
  const isStacked = (): boolean =>
    (scene.registry.get('v2Viewport') as { family?: string } | undefined)?.family === 'stacked';
  let artKey = '';
  let artShown = true;
  const paintArt = (r: Rect): void => {
    const stacked = isStacked();
    const key = `${r.x}|${r.y}|${r.w}|${r.h}|${stacked ? 's' : 'w'}`;
    if (key === artKey) return;
    artKey = key;
    art.clear();
    art.fillStyle(hexToNumber(PALETTE_V2.woodDark), 1);
    art.fillRect(0, 0, r.w, r.h);
    art.lineStyle(1, hexToNumber(PALETTE_V2.woodUmber), 0.35);
    for (let y = 8; y < r.h; y += 16) art.lineBetween(0, y, r.w, y);
    // The upper dock is visible on title/closing in portrait. A low-contrast
    // tile frieze keeps that strip painted instead of an empty plank field.
    for (let y = 4; y < Math.min(r.h, 84); y += 12) {
      for (let x = (y / 12) % 2 ? 0 : 12; x < r.w; x += 24) {
        art.fillStyle(hexToNumber(PALETTE_V2.woodUmber), 0.22);
        art.fillRect(x, y, 10, 6);
      }
    }
    for (let x = 16; x < r.w - 8; x += 48) {
      art.fillStyle(hexToNumber(PALETTE_V2.lanternYellow), 0.18);
      art.fillCircle(x, 10, 3);
    }
    const cx = Math.floor(r.w / 2);
    const cy = stacked ? Math.floor(r.h * 0.66) : Math.floor(r.h * 0.72);
    const bw = Math.min(r.w - 48, stacked ? 200 : 168);
    if (bw < 64) return;
    const bh = Math.min(r.h - 96, Math.floor(bw * (stacked ? 0.5 : 0.42)));
    if (bh < 24) return;
    art.fillStyle(hexToNumber(PALETTE_V2.cream), 1);
    art.fillEllipse(cx, cy, bw, bh);
    art.fillStyle(hexToNumber(PALETTE_V2.brothGold), 1);
    art.fillEllipse(cx, cy - 2, bw - 10, bh - 10);
    art.lineStyle(2, hexToNumber(PALETTE_V2.woodUmber), 0.8);
    art.strokeEllipse(cx, cy, bw, bh);
    for (let i = -2; i <= 2; i++)
      art.lineBetween(cx + i * 14 - 6, cy - 6, cx + i * 14 + 6, cy - 10);
    art.fillStyle(hexToNumber(PALETTE_V2.cream), 1);
    art.fillCircle(cx - bw / 5, cy - 4, 7);
    art.fillCircle(cx + bw / 5, cy - 4, 7);
    art.fillStyle(hexToNumber(PALETTE_V2.lanternYellow), 1);
    art.fillCircle(cx - bw / 5, cy - 4, 3);
    art.fillCircle(cx + bw / 5, cy - 4, 3);
    art.fillStyle(hexToNumber(PALETTE_V2.nightDeep), 1);
    art.fillRect(cx - 8, cy - bh / 2 - 2, 16, 10);
  };
  paintArt(dock);

  const focused = (day: LiveDay | null) =>
    day?.cats.find((c) => c.id === day.counter.focusCatId) ?? null;

  const enqueueHold = (widget: Widget, elapsedMs: number): void => {
    const day = bridge.getState().day;
    const cat = focused(day);
    if (!cat || !day || day.counter.broth !== null) return;
    bridge.enqueue({
      t: 'ladle',
      broth: cat.recipeId,
      hold: Math.min(1000, Math.round(elapsedMs)),
    });
    pulse(widget, verbSfx('counter.pot'));
  };

  /** Every committed verb gets motion (squash-tint), sound and haptics (F2/F3). */
  const pulse = (widget: Widget, sfx: Parameters<typeof audio.play>[0], tint = 0xc7b9a8): void => {
    const visual = widget.handle.container.list[1] as Phaser.GameObjects.NineSlice | undefined;
    visual?.setTint(tint);
    scene.tweens?.add?.({
      targets: visual,
      alpha: 0.6,
      duration: 90,
      yoyo: true,
      onComplete: () => visual?.setTint(0xffffff),
    });
    audio.play(sfx);
    navigator.vibrate?.(10);
  };

  const feedback = (widget: Widget, elapsedMs: number): void => {
    const w = globalThis as unknown as {
      __nyanCounter?: { shortHoldFeedback?: number; shortHoldMs?: number };
    };
    w.__nyanCounter = {
      ...w.__nyanCounter,
      shortHoldFeedback: (w.__nyanCounter?.shortHoldFeedback ?? 0) + 1,
      shortHoldMs: Math.round(elapsedMs),
    };
    pulse(widget, 'boil', 0xd8cbbb);
  };

  const bind = (widget: Widget): void => {
    const id = widget.slot.id;
    if (id === 'counter.pot') {
      let downAt = 0;
      let fired = false;
      const down = (): void => {
        downAt = performance.now();
        fired = false;
        const w = globalThis as unknown as {
          __nyanCounter?: { firstGestureAtMs?: number };
        };
        w.__nyanCounter = { ...w.__nyanCounter, firstGestureAtMs: downAt };
      };
      const finish = (event: 'up' | 'out', pointer: Phaser.Input.Pointer): void => {
        if (event === 'up' && pointer.wasCanceled) {
          downAt = 0;
          fired = true;
          return;
        }
        const decision = ladleCommitEvent(event, pointer);
        if (decision === 'ignore') return;
        if (decision === 'cancel') {
          downAt = 0;
          fired = true;
          return;
        }
        if (fired || !downAt) return;
        const elapsed = performance.now() - downAt;
        downAt = 0;
        fired = true;
        if (isLadleHold(elapsed)) enqueueHold(widget, elapsed);
        else feedback(widget, elapsed);
      };
      const up = (pointer: Phaser.Input.Pointer): void => finish('up', pointer);
      const out = (pointer: Phaser.Input.Pointer): void => finish('out', pointer);
      widget.handle.hitTarget.on('pointerdown', down);
      widget.handle.hitTarget.on('pointerup', up);
      widget.handle.hitTarget.on('pointerout', out);
      widget.detach = () => {
        widget.handle.hitTarget.off('pointerdown', down);
        widget.handle.hitTarget.off('pointerup', up);
        widget.handle.hitTarget.off('pointerout', out);
      };
      return;
    }
    if (id === 'counter.basket') {
      const hold = attachHold(widget.handle.hitTarget, () => {
        basketDownAt = performance.now();
      });
      const tap = attachTap(widget.handle.hitTarget, () => {
        bridge.enqueue({
          t: 'noodles',
          stop: Math.round(basketCursor(performance.now() - basketDownAt)),
        });
        basketDownAt = 0;
        pulse(widget, 'sizzle');
      });
      widget.detach = () => {
        hold();
        tap();
      };
      return;
    }
    widget.detach = attachTap(widget.handle.hitTarget, () => {
      const day = bridge.getState().day;
      let cmd: Command | null = null;
      if (id === 'counter.serve') cmd = { t: 'serve' };
      else if (id === 'counter.sweep') cmd = { t: 'sweep' };
      else if (id === 'counter.event') {
        const event = day?.events.find((e) => !e.resolved);
        if (event) cmd = { t: 'event', id: event.id, action: 'clear' };
      } else if (id.startsWith('counter.top.')) {
        const index = Number(id.slice('counter.top.'.length));
        const topping = focused(day)?.requiredToppings[index];
        if (topping) cmd = { t: 'topping', id: topping };
      }
      const sfx = verbSfx(id);
      if (cmd) {
        bridge.enqueue(cmd);
        pulse(widget, sfx);
      }
    });
  };

  const toppingLabel = (topping: string | undefined): string =>
    (topping && TOP_LABELS[topping]) || (topping ? topping.slice(0, 4).toUpperCase() : 'TOP');

  const ensureWidget = (slot: CounterSlot): Widget => {
    const existing = widgets.get(slot.id);
    if (existing) {
      existing.slot = slot;
      existing.handle.setPosition(slot.rect.x, slot.rect.y);
      return existing;
    }
    const handle = createToolButton(scene, {
      id: slot.id,
      x: slot.rect.x,
      y: slot.rect.y,
      zone: 'counter',
      group: 'counter',
    });
    const index = Number(slot.id.slice('counter.top.'.length));
    const label = createPixelText(scene, {
      id: `${slot.id}.label`,
      x: slot.rect.x + 2,
      y: slot.rect.y + 12,
      text:
        LABELS[slot.id] ?? toppingLabel(focused(bridge.getState().day)?.requiredToppings[index]),
      role: 'body',
      color: 'ink',
      parentRect: slot.rect,
    });
    const widget: Widget = { handle, label, slot, detach: null };
    bind(widget);
    widgets.set(slot.id, widget);
    return widget;
  };

  const place = (): void => {
    for (const slot of allCounterSlots(slots)) {
      const widget = ensureWidget(slot);
      setPixelTextPosition(
        widget.label,
        `${slot.id}.label`,
        slot.rect.x + 2,
        slot.rect.y + 12,
        slot.rect,
        widget.label.text,
        7,
      );
    }
  };

  /**
   * One source of truth for a single widget: the container, its label and the
   * audit registry all flip together. A widget is shown only when the active
   * layout and the dock flag both allow it.
   */
  const showWidget = (id: CounterSlotId, widget: Widget): void => {
    const on = activeIds.has(id) && visible;
    widget.handle.setVisible(on);
    setTargetVisible(id, on);
    widget.label.setVisible(on);
    setTextVisible(`${id}.label`, on);
  };
  const applyVisibility = (): void => {
    for (const [id, widget] of widgets) showWidget(id, widget);
  };

  /** The focused cat's required toppings, indexed by slot (`counter.top.N`). */
  const toppingFor = (day: LiveDay | null, id: string): string | undefined => {
    const index = Number(id.slice('counter.top.'.length));
    return focused(day)?.requiredToppings[index];
  };
  /** Retitle one topping widget, then re-apply its visibility so the label,
   * container and audit registry stay in step (setText resets nothing else). */
  const refreshToppingLabel = (id: string, widget: Widget, day: LiveDay | null): void => {
    const topping = toppingFor(day, id);
    if (topping) widget.label.setText(toppingLabel(topping));
    showWidget(id as CounterSlotId, widget);
  };

  /** Mirrors applyVisibility() against the drawn objects, not just flags. */
  const widgetShown = (id: CounterSlotId): boolean => {
    const widget = widgets.get(id);
    if (!widget) return false;
    const labelVisible = widget.label.visible === true;
    const containerVisible = widget.handle.container.visible !== false;
    return visible && activeIds.has(id) && labelVisible && containerVisible;
  };

  place();

  return {
    sync(opts, day) {
      slots = layoutCounter(dock, opts);
      activeIds = new Set<CounterSlotId>(allCounterSlots(slots).map((s) => s.id));
      // place() re-registers audit text (which resets visibility), so apply
      // the visibility flags afterwards. Topping widgets are retitled and then
      // re-shown LAST so a label set never leaves the audit registry thinking
      // the label is visible while the drawn label is hidden.
      place();
      applyVisibility();
      for (const [id, widget] of widgets) {
        if (id.startsWith('counter.top.')) refreshToppingLabel(id, widget, day);
      }
    },
    setVisible(v) {
      visible = v;
      // The dock's code-drawn bowl is scenery, not a service control. Keep it
      // painted outside service too, otherwise portrait title/closing leave a
      // blank strip immediately above Play.
      artShown = v || isStacked();
      art.setVisible(artShown);
      applyVisibility();
    },
    onViewportChange(next) {
      Object.assign(dock, next);
      art.setPosition(dock.x, dock.y);
      paintArt(dock);
      art.setVisible(artShown);
    },
    isShown(id) {
      return widgetShown(id as CounterSlotId);
    },
    destroy() {
      art.destroy();
      for (const [id, widget] of widgets) {
        widget.detach?.();
        destroyPixelText(`${id}.label`, widget.label);
        widget.handle.destroy();
      }
      widgets.clear();
    },
  };
}
