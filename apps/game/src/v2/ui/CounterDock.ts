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
  let basketDownAt = 0;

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

  place();

  return {
    sync(opts, day) {
      slots = layoutCounter(dock, opts);
      const active = new Set<CounterSlotId>(allCounterSlots(slots).map((s) => s.id));
      for (const [id, widget] of widgets) {
        const on = active.has(id) && visible;
        widget.handle.setVisible(on);
        setTargetVisible(id, on);
        // Hide the drawn BitmapText as well as its audit entry: the audit hook
        // cannot make a Phaser object invisible on its own.
        widget.label.setVisible(on);
        setTextVisible(`${id}.label`, on);
      }
      place();
      for (const [id, widget] of widgets) {
        if (!id.startsWith('counter.top.')) continue;
        const index = Number(id.slice('counter.top.'.length));
        const topping = focused(day)?.requiredToppings[index];
        if (topping) widget.label.setText(toppingLabel(topping));
      }
    },
    setVisible(v) {
      visible = v;
      for (const [id, widget] of widgets) {
        widget.handle.setVisible(v);
        setTargetVisible(id, v);
        widget.label.setVisible(v);
        setTextVisible(`${id}.label`, v);
      }
    },
    onViewportChange(next) {
      Object.assign(dock, next);
    },
    destroy() {
      for (const [id, widget] of widgets) {
        widget.detach?.();
        destroyPixelText(`${id}.label`, widget.label);
        widget.handle.destroy();
      }
      widgets.clear();
    },
  };
}
