/**
 * G1.5 Kit A buttons. Containers are positioned at their top-left corner;
 * the child NineSlice is at local (0, 0) with origin (0, 0). All interactive
 * skins go through hit.ts so the UX audit sees real touch geometry.
 */
import type Phaser from 'phaser';
import { registerTarget, setTargetBounds, setTargetVisible, unregisterTarget } from '../hit';
import { setTextVisible } from '../audit';
import { motionTokensForScene, type MotionTokens } from './motion';
import { SLICE_SKINS, makeSlice } from './nineSlice';
import { createPixelText, destroyPixelText, setPixelTextPosition } from '../text';
import { V2_UI_ATLAS_KEY } from '../../boot/preload';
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
  /** Live tokens: re-resolved on every press so OS changes take effect (F6). */
  readonly tokens: MotionTokens;
  /** Dimensions of the animated skin (the hit target stays fixed). */
  visualSize(): { displayW: number; displayH: number };
  setState(s: KitButtonState): void;
  setVisible(v: boolean): void;
  /** Move the whole widget (incl. audit rects) after a viewport change. */
  setPosition(x: number, y: number): void;
  /** Swap the icon frame in place (e.g. mute toggling sound_on/sound_off). */
  setIcon?(key: string): void;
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

/** Only the button that started a press may complete it. Mouse buttons share
 *  one Phaser Pointer object, so pointer identity alone is not enough; touch
 *  and pen events report button 0 and stay eligible. */
export function isPrimaryButtonEvent(pointer: { wasTouch?: boolean; button?: number }): boolean {
  return pointer.wasTouch === true || (pointer.button ?? 0) === 0;
}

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

/** Common container, fixed hit target, animated visual and state machine. */
export function buildHandle(parts: SharedHandleParts): BaseButtonHandle {
  const { scene, id, x, y, w, h, skin, zone, group, words, onClick } = parts;
  const container = scene.add.container(x, y);
  // The registered NineSlice is a STATIONARY hit box. Phaser's pointer hit-area
  // is tied to the object's transform, so scaling it during a press can drop a
  // valid edge release. Visual squash/bounce happens on a separate sibling.
  const bg = makeSlice(scene, skin, w, h);
  bg.setAlpha(0.001);
  const visual = makeSlice(scene, skin, w, h);
  container.add([bg, visual]);
  registerTarget(scene, bg, { id, group, zone, uiW: w, uiH: h, words, uiX: x, uiY: y });
  let state: KitButtonState = 'default';
  // Resolve at every interaction: the OS preference can change while the
  // gallery is open, so a creation-time snapshot would go stale (F6).
  const tokensNow = (): MotionTokens => motionTokensForScene(scene);
  const apply = (animate = false): boolean => {
    const tokens = tokensNow();
    visual.setTint(STATE_TINT[state]);
    const squash = state === 'pressed' ? PRESS_SQUASH : 0;
    if (animate && scene.tweens?.add) {
      // Rapid taps must not leave competing tweens fighting over the visual.
      scene.tweens.killTweensOf?.(visual);
      if (tokens.reduced) {
        visual.setDisplaySize(w, h);
        visual.setAlpha(0.6);
        scene.tweens.add({
          targets: visual,
          alpha: 1,
          duration: tokens.fadeMs,
          ease: 'Linear',
        });
      } else {
        visual.setAlpha(1);
        scene.tweens.add({
          targets: visual,
          displayWidth: w - squash,
          displayHeight: h - squash,
          duration: state === 'pressed' ? tokens.pressDownMs : tokens.pressBackMs,
          ease: state === 'pressed' ? 'Quad.easeOut' : tokens.pressEase,
        });
      }
    } else {
      // The visual uses the display-size model consistently in both paths.
      visual.setDisplaySize(w - squash, h - squash);
      visual.setAlpha(1);
    }
    return tokens.reduced;
  };
  apply();
  let pressedBy: Phaser.Input.Pointer | null = null;
  let pressedButton = 0;
  const setState = (s: KitButtonState): void => {
    if (s !== 'pressed') {
      pressedBy = null;
      pressedButton = 0;
    }
    if (s === state) return;
    state = s;
    apply(true);
  };
  const cancel = (pointer: Phaser.Input.Pointer): void => {
    if (pressedBy === pointer) setState('default');
  };
  bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    if (state === 'disabled' || pressedBy || !isPrimaryButtonEvent(pointer)) return;
    pressedBy = pointer;
    pressedButton = pointer.button ?? 0;
    setState(nextButtonState(state, 'down'));
  });
  bg.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (pressedBy !== pointer || state !== 'pressed') return;
    if (pointer.wasCanceled) {
      // Touchcancel emits pointerup with wasCanceled before pointerout.
      setState('default');
      return;
    }
    if ((pointer.button ?? 0) !== pressedButton) return;
    setState(nextButtonState(state, 'up'));
    onClick?.();
  });
  bg.on('pointerout', cancel);
  // pointerupoutside belongs to the scene input plugin, not a game object.
  scene.input?.on('pointerupoutside', cancel);
  bg.once?.('destroy', () => scene.input?.off('pointerupoutside', cancel));
  return {
    container,
    hitTarget: bg,
    get tokens() {
      return tokensNow();
    },
    visualSize: () => ({ displayW: visual.displayWidth, displayH: visual.displayHeight }),
    setState,
    setVisible: (v: boolean) => {
      if (!v && pressedBy) cancel(pressedBy);
      container.setVisible(v);
      setTargetVisible(id, v);
    },
    setPosition: (nx: number, ny: number) => {
      container.setPosition(nx, ny);
      setTargetBounds(id, { x: nx, y: ny, w, h });
    },
    destroy: () => {
      scene.tweens?.killTweensOf?.(visual);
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
  const labelX = (px: number) => px + Math.floor(uiW / 2) - 3 * Math.max(1, label.length - 1);
  const labelY = (py: number) => py + Math.floor((uiH - 7) / 2);
  handle.setVisible = (v: boolean) => {
    baseSetVisible(v);
    text.setVisible(v);
    setTextVisible(`${id}.label`, v);
  };
  const baseSetPosition = handle.setPosition;
  handle.setPosition = (nx: number, ny: number) => {
    baseSetPosition(nx, ny);
    setPixelTextPosition(
      text,
      `${id}.label`,
      labelX(nx),
      labelY(ny),
      { x: nx, y: ny, w: uiW, h: uiH },
      label,
      7,
    );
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
  const { id = 'kit.a.tool', x, y, zone = 'hud', group = 'kit.a', iconKey, onClick } = options;
  const handle = buildHandle({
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
  // Icons live inside the button container, so they move and hide with it and
  // never enlarge the audited hit box. Missing atlas frames degrade to a plain
  // cream square, the same fallback as before.
  let icon: Phaser.GameObjects.Image | null = null;
  const frameExists = (key: string): boolean =>
    !!scene.textures?.exists(V2_UI_ATLAS_KEY) && !!scene.textures.get(V2_UI_ATLAS_KEY)?.has?.(key);
  if (iconKey && frameExists(iconKey)) {
    icon = scene.add
      .image(16, 16, V2_UI_ATLAS_KEY, iconKey)
      .setOrigin(0.5, 0.5)
      .setDisplaySize(24, 24);
    handle.container.add(icon);
  }
  handle.setIcon = (key: string): void => {
    if (!frameExists(key)) return;
    if (!icon) {
      icon = scene.add
        .image(16, 16, V2_UI_ATLAS_KEY, key)
        .setOrigin(0.5, 0.5)
        .setDisplaySize(24, 24);
      handle.container.add(icon);
      return;
    }
    icon.setTexture(V2_UI_ATLAS_KEY, key).setDisplaySize(24, 24);
  };
  return handle;
}
