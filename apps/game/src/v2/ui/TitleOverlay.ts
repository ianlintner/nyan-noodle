/**
 * G3.4 title phase. The crest sits strictly above roomCentre; title.play uses
 * the frozen primaryBtn slot so shell.spec.ts's dock-centre gold sample passes.
 */
import type Phaser from 'phaser';
import type { Rect, ViewportModel } from '../boot/viewport';
import { layout } from './layout/table';
import { createPrimaryButton, type BaseButtonHandle } from './kit/buttons';
import { fullscreenAvailable, isFullscreen, toggleFullscreen, watchFullscreen } from './fullscreen';

export const CREST_W_MAX = 180;
export const CREST_RATIO = 84 / 256;

export type TitleLayout = { crest: Rect; play: Rect; full: Rect | null };

/** Full-screen button width/height in UI px, and clearance around neighbours. */
export const FULL_BTN_W = 140;
export const FULL_BTN_H = 32;

/** Integer rects: crest between HUD and room, play exactly at primaryBtn. */
export function titleLayout(vp: ViewportModel): TitleLayout {
  const r = layout(vp);
  // On narrow (stacked) screens the shell's outside-backdrop pixel sits just
  // left of the room; keep the crest clear of that strip (deviation from the
  // 180 px crest cap required by frozen shell.spec.ts's backdrop sample).
  const cap = vp.family === 'stacked' ? Math.min(180, vp.uiW - 80) : 180;
  const w = Math.max(64, Math.min(cap, Math.floor(vp.stage.w / vp.uiZoom) - 16));
  const h = Math.round(w * CREST_RATIO);
  const crest: Rect = {
    x: Math.floor((vp.uiW - w) / 2),
    y: r.hudTop.y + r.hudTop.h + 8,
    w,
    h,
  };
  // One labelled control on the title screen. Phones keep their old layout;
  // elsewhere it sits under the crest and well clear of Play.
  const y = crest.y + crest.h + 6;
  const full: Rect | null =
    vp.size === 'phone' || y + FULL_BTN_H + 4 > r.primaryBtn.y
      ? null
      : { x: Math.floor((vp.uiW - FULL_BTN_W) / 2), y, w: FULL_BTN_W, h: FULL_BTN_H };
  return { crest, play: r.primaryBtn, full };
}

type Crest = Phaser.GameObjects.GameObject & {
  setPosition(x: number, y: number): unknown;
  setVisible(v: boolean): unknown;
  setDisplaySize(w: number, h: number): unknown;
  destroy(): void;
};

export type TitleOverlayHandle = {
  setVisible(v: boolean): void;
  setContinue(hasSave: boolean): void;
  sync(vp: ViewportModel): void;
  destroy(): void;
};

/** `atlasKey` is the preloaded UI atlas; a missing crest frame falls back to a flat plate. */
export function createTitleOverlay(
  scene: Phaser.Scene,
  atlasKey: string,
  onPlay: () => void,
): TitleOverlayHandle {
  const vp = scene.registry.get('v2Viewport') as ViewportModel;
  const initial = titleLayout(vp);
  let crest: Crest;
  if (scene.textures?.exists(atlasKey) && scene.textures.get(atlasKey).has('ui/crest_title')) {
    const image = scene.add.image(initial.crest.x, initial.crest.y, atlasKey, 'ui/crest_title');
    image.setOrigin(0, 0).setDisplaySize(initial.crest.w, initial.crest.h);
    crest = image;
  } else {
    const rect = scene.add.rectangle(
      initial.crest.x,
      initial.crest.y,
      initial.crest.w,
      initial.crest.h,
      0xf2b84b,
    );
    rect.setOrigin(0, 0);
    crest = rect;
  }
  let label = 'Play';
  const build = (): BaseButtonHandle =>
    createPrimaryButton(scene, {
      id: 'title.play',
      x: initial.play.x,
      y: initial.play.y,
      uiW: 140,
      uiH: 36,
      label,
      zone: 'counter',
      group: 'title',
      onClick: onPlay,
    });
  let play = build();
  let fullLabel = isFullscreen() ? 'Exit full screen' : 'Full screen';
  const buildFull = (): BaseButtonHandle | null => {
    const rect = initial.full;
    if (!rect || !fullscreenAvailable()) return null;
    return createPrimaryButton(scene, {
      id: 'title.full',
      x: rect.x,
      y: rect.y,
      uiW: rect.w,
      uiH: rect.h,
      label: fullLabel,
      zone: 'counter',
      group: 'title',
      onClick: toggleFullscreen,
    });
  };
  let full = buildFull();

  let visible = false;
  play.setVisible(false);
  crest.setVisible(false);
  full?.setVisible(false);
  // The hub can drive full screen from its own document, so the caption must
  // refresh when either document changes, not only on an iframe key press.
  const unwatch = watchFullscreen(() => {
    const next = isFullscreen() ? 'Exit full screen' : 'Full screen';
    if (next === fullLabel) return;
    fullLabel = next;
    full?.destroy();
    full = buildFull();
    full?.setVisible(visible);
  });
  return {
    setVisible(v) {
      visible = v;
      crest.setVisible(v);
      play.setVisible(v);
      full?.setVisible(v);
    },
    setContinue(hasSave) {
      const next = hasSave ? 'Continue' : 'Play';
      if (next === label) return;
      label = next;
      play.destroy();
      play = build();
      play.setVisible(visible);
    },
    sync(nextVp) {
      const r = titleLayout(nextVp);
      Object.assign(initial, r);
      crest.setPosition(r.crest.x, r.crest.y);
      crest.setDisplaySize(r.crest.w, r.crest.h);
      play.setPosition(r.play.x, r.play.y);
      if (!r.full) {
        full?.destroy();
        full = null;
      } else if (full) {
        full.setPosition(r.full.x, r.full.y);
      } else {
        full = buildFull();
        full?.setVisible(visible);
      }
    },
    destroy() {
      unwatch();
      crest.destroy();
      play.destroy();
      full?.destroy();
      full = null;
    },
  };
}
