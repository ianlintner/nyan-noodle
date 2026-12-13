/**
 * G1.5 Kit A buttons. Containers are positioned at their top-left corner;
 * the child NineSlice is at local (0, 0) with origin (0, 0). All interactive
 * skins go through hit.ts so the UX audit sees real touch geometry.
 */
import type Phaser from 'phaser';
import { registerTarget, setTargetVisible, unregisterTarget } from '../hit';
import { setTextVisible } from '../audit';
import { motionTokensForScene, type MotionTokens } from './motion';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText } from '../text';
import type { Rect, ViewportModel } from '../../boot/viewport';

/** Pure gallery geometry shared by the scene and the unit tests. */
export type KitLayout = {
  mode: 'stacked' | 'side';
  baseX: number;
  contentY: number;
  primary: Rect;
  row: Rect;
  card: Rect;
  toast: Rect;
};

export function kitLayout(vp: ViewportModel): KitLayout {
  const contentY = vp.uiSafe.top + 44;
  const baseX = vp.uiFrameX + vp.uiSafe.left + 8;
  const stacked = vp.family === 'stacked';
  return {
    mode: stacked ? 'stacked' : 'side',
    baseX,
    contentY,
    primary: { x: baseX, y: contentY, w: 140, h: 36 },
    row: { x: baseX, y: contentY + 44, w: 196, h: 36 },
    card: stacked
      ? { x: baseX, y: contentY + 88, w: 96, h: 120 }
      : { x: baseX + 212, y: contentY, w: 96, h: 120 },
    toast: { x: baseX, y: contentY + (stacked ? 216 : 88), w: 200, h: 32 },
  };
}

export type KitButtonState = 'default' | 'pressed' | 'disabled';

export type BaseButtonHandle = {
  container: Phaser.GameObjects.Container;
  hitTarget: Phaser.GameObjects.NineSlice;
  /** Tokens this instance resolved at creation time (e2e asserts the F6 swap). */
  readonly tokens: MotionTokens;
  setState(s: KitButtonState): void;
  setVisible(v: boolean): void;
  destroy(): void;
};

export type PrimaryButtonOptions = {
  id?: string;
  x: number;
  y: number;
  label?: string;
  uiW?: number;
  uiH?: number;
  zone?: 'hud' | 'counter' | 'sheet' | 'world';
  group?: string;
  onClick?: () => void;
};

export type ToolButtonOptions = {
  id?: string;
  x: number;
  y: number;
  iconKey?: string;
  zone?: 'hud' | 'counter' | 'sheet' | 'world';
  group?: string;
  onClick?: () => void;
};

/** Pure state tint map; tests assert this without a Phaser scene. */
export const STATE_TINT: Record<KitButtonState, number> = {
  default: 0xffffff,
  pressed: 0xc7b9a8,
  disabled: 0x8b93a1,
};

/** Squash amount in UI px applied for `pressDownMs` then released.
 *  Both animated and static paths use display size so the hit box is stable. */
export const PRESS_SQUASH = 2;

export function nextButtonState(current: KitButtonState, event: 'down' | 'up'): KitButtonState {
  if (current === 'disabled') return current;
  return event === 'down' ? 'pressed' : 'default';
}

export type SharedHandleParts = {
  scene: Phaser.Scene;
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  skin: (typeof SLICE_SKINS)[keyof typeof SLICE_SKINS];
  zone: 'hud' | 'counter' | 'sheet' | 'world';
  group: string;
  words: number;
  onClick?: () => void;
};

/** Common container, NineSlice, hit registration and animated state machine. */
export function buildHandle(parts: SharedHandleParts): BaseButtonHandle {
  const { scene, id, x, y, w, h, skin, zone, group, words, onClick } = parts;
  const container = scene.add.container(x, y);
  const bg = makeSlice(scene, skin, w, h);
  container.add(bg);
  registerTarget(scene, bg, { id, group, zone, uiW: w, uiH: h, words, uiX: x, uiY: y });
  // F6: read the OS matchMedia preference AND the URL flag through the same
  // helper the audit hook uses; never rely on a registry key nobody sets.
  const tokens: MotionTokens = motionTokensForScene(scene);
  let state: KitButtonState = 'default';
  const apply = (animate = false): void => {
    bg.setTint(STATE_TINT[state]);
    const squash = state === 'pressed' ? PRESS_SQUASH : 0;
    if (animate && scene.tweens?.add) {
      if (tokens.reduced) {
        // F6: reduced motion never squashes/bounces; a short opacity fade only.
        bg.setAlpha(0.6);
        scene.tweens.add({ targets: bg, alpha: 1, duration: tokens.fadeMs, ease: 'Linear' });
      } else {
        scene.tweens.add({
          targets: bg,
          displayWidth: w - squash,
          displayHeight: h - squash,
          duration: state === 'pressed' ? tokens.pressDownMs : tokens.pressBackMs,
          ease: state === 'pressed' ? 'Quad.easeOut' : tokens.pressEase,
        });
      }
    } else {
      // Same display-size model as the tween: scale the texture, not the hit box.
      bg.setDisplaySize(w - squash, h - squash);
    }
  };
  const setState = (s: KitButtonState): void => {
    const changed = s !== state;
    state = s;
    apply(changed);
  };
  bg.on('pointerdown', () => {
    if (state === 'disabled') return;
    setState(nextButtonState(state, 'down'));
  });
  bg.on('pointerup', () => {
    if (state === 'disabled') return;
    setState(nextButtonState(state, 'up'));
    onClick?.();
  });
  apply();
  return {
    container,
    hitTarget: bg,
    tokens,
    setState,
    setVisible: (v: boolean) => {
      container.setVisible(v);
      setTargetVisible(id, v);
    },
    destroy: () => {
      unregisterTarget(id);
      container.destroy();
    },
  };
}

export function createPrimaryButton(
  scene: Phaser.Scene,
  options: PrimaryButtonOptions,
): BaseButtonHandle {
  const {
    id = 'kit.a.primary',
    x,
    y,
    label = 'Play',
    uiW = 140,
    uiH = 36,
    zone = 'hud',
    group = 'kit.a',
    onClick,
  } = options;
  const handle = buildHandle({
    scene,
    id,
    x,
    y,
    w: uiW,
    h: uiH,
    skin: SLICE_SKINS.btn_hero,
    zone,
    group,
    words: label.split(/\s+/).filter(Boolean).length,
    onClick,
  });
  const text = createPixelText(scene, {
    id: `${id}.label`,
    x: x + Math.floor(uiW / 2) - 3 * Math.max(1, label.length - 1),
    y: y + Math.floor((uiH - 7) / 2),
    text: label,
    role: 'body',
    color: 'ink',
    parentRect: { x, y, w: uiW, h: uiH },
  });
  const baseDestroy = handle.destroy;
  const baseSetVisible = handle.setVisible;
  handle.setVisible = (v: boolean) => {
    baseSetVisible(v);
    text.setVisible(v);
    setTextVisible(`${id}.label`, v);
  };
  handle.destroy = () => {
    destroyPixelText(`${id}.label`, text);
    baseDestroy();
  };
  return handle;
}

export function createToolButton(
  scene: Phaser.Scene,
  options: ToolButtonOptions,
): BaseButtonHandle {
  const { id = 'kit.a.tool', x, y, zone = 'hud', group = 'kit.a', onClick } = options;
  return buildHandle({
    scene,
    id,
    x,
    y,
    w: 32,
    h: 32,
    skin: SLICE_SKINS.btn_cream,
    zone,
    group,
    words: 1,
    onClick,
  });
}
