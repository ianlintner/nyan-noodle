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

/** Preferred Full screen button size in UI px, and clearance around neighbours. */
export const FULL_BTN_W = 140;
export const FULL_BTN_H = 32;
/** Minimum distance from any other title control (crest, Play, pill, gear). */
export const FULL_GAP = 6;
/** Longest caption the control shows ("Exit full screen"). */
export const FULL_LABEL_MAX = 'Exit full screen';
/** Horizontal advance per glyph and the half-advance centring offset (ui/text.ts, ui/kit/buttons.ts). */
const X_ADVANCE = 6;
const HALF_ADVANCE = X_ADVANCE / 2;

/**
 * Where `createPrimaryButton` starts the caption inside a skin of width `w`,
 * and how wide the glyphs are: the label starts at
 * `floor(w / 2) - HALF_ADVANCE * (len - 1)` and spans
 * `X_ADVANCE * len - 1`, so a width below `FULL_MIN_W` pushes "Exit full
 * screen" (len 16, 95 UI px of glyphs) past the right edge of the skin: at
 * w = 97 the label runs from x+3 to x+98, one pixel outside. 100 keeps a 3 px
 * inset on both sides.
 */
export function fullLabelFits(w: number): boolean {
  const len = FULL_LABEL_MAX.length;
  const start = Math.floor(w / 2) - HALF_ADVANCE * Math.max(1, len - 1);
  return start >= 0 && start + X_ADVANCE * len - 1 <= w;
}
/** The narrowest skin width that keeps the longest caption inside the skin. */
export const FULL_MIN_W = 100;
/** Touch-target floor for a counter-zone control (ui/hit.ts). */
export const FULL_MIN_H = 32;

/**
 * Sizes tried, in order, when the preferred one does not fit. Every size
 * clears the 32 UI px counter-zone touch floor, and every size is at least
 * FULL_MIN_W so the longest caption stays inside its skin.
 */
const FULL_SIZES: readonly (readonly [number, number])[] = [
  [FULL_BTN_W, FULL_BTN_H],
  [128, 32],
  [112, 32],
  [FULL_MIN_W, 32],
];

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const gapX = (a: Rect, b: Rect): number => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
const gapY = (a: Rect, b: Rect): number => Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));

/**
 * One labelled Full screen control on the title screen, on every layout the
 * browser allows full screen on except phones (which keep their old layout).
 * Tiers, in order, each trying the sizes above:
 *  1. under the crest, between it and Play (the normal desktop case);
 *  2. in the HUD strip, right of the status pill and left of the gear;
 *  3. between the gear/crest and the bottom of the dock, clear of Play;
 *  4. beside or below Play inside the dock, at FULL_MIN_W (cramped tablets).
 * If no tier fits (a very small window at reduced DPR with largeUi, where the
 * dock has no free pixel), the control is omitted (full: null) rather than
 * overlapping another control or throwing out of create/resize: the optional
 * Full screen button must never abort the title, morning tray and settings.
 * Settings keeps its own full-screen entry, so nothing is lost.
 */
export function titleLayout(vp: ViewportModel): TitleLayout {
  const r = layout(vp);
  // On narrow (stacked) screens the shell's outside-backdrop pixel sits just
  // left of the room; keep the crest clear of that strip (deviation from the
  // 180 px crest cap required by frozen shell.spec.ts's backdrop sample).
  const cap = vp.family === 'stacked' ? Math.min(180, vp.uiW - 80) : 180;
  // The crest is decoration: it also yields to the dock, so a short window at
  // a large UI scale (wide but only ~200 UI px tall) never draws it over Play.
  const room = Math.max(64, Math.min(cap, Math.floor(vp.stage.w / vp.uiZoom) - 16));
  const maxH = Math.max(1, r.primaryBtn.y - FULL_GAP - (r.hudTop.y + r.hudTop.h + 8));
  const w = room * CREST_RATIO <= maxH ? room : Math.max(64, Math.floor(maxH / CREST_RATIO));
  const h = Math.min(maxH, Math.round(w * CREST_RATIO));
  const crest: Rect = {
    x: Math.floor((vp.uiW - w) / 2),
    y: r.hudTop.y + r.hudTop.h + 8,
    w,
    h,
  };
  // The landscape counter can be narrower than the 140-unit button.
  const play = {
    ...r.primaryBtn,
    x: Math.max(
      vp.uiSafe.left,
      Math.min(r.primaryBtn.x, vp.uiW - vp.uiSafe.right - r.primaryBtn.w),
    ),
  };
  if (vp.size === 'phone') return { crest, play, full: null };

  // `hudTop` is the container the pill and gear sit in, not an obstacle of its
  // own: the strip tier places the control inside it, clear of the pill.
  const obstacles: readonly Rect[] = [r.statusPill, r.gearBtn, play, crest];
  const onScreen = (rect: Rect): boolean =>
    rect.x >= 0 && rect.x + rect.w <= vp.uiW && rect.y >= 0 && rect.y + rect.h <= vp.uiH;
  // Clearance: apart on both axes by FULL_GAP, i.e. no overlap and no
  // corner-touching either. One axis may be negative (a widget above the crest
  // has no horizontal relation to it); the other must clear FULL_GAP.
  const fits = (rect: Rect): boolean =>
    obstacles.every(
      (other) =>
        !overlap(rect, other) && Math.max(gapX(rect, other), gapY(rect, other)) >= FULL_GAP,
    ) && onScreen(rect);

  const centered = (fy: number, fw: number, fh: number): Rect => ({
    x: Math.floor((vp.uiW - fw) / 2),
    y: fy,
    w: fw,
    h: fh,
  });

  // Tier 1: under the crest, above Play.
  for (const [fw, fh] of FULL_SIZES) {
    const fy = crest.y + crest.h + FULL_GAP;
    const rect = centered(fy, fw, fh);
    if (fy + fh <= play.y - FULL_GAP && fits(rect)) return { crest, play, full: rect };
  }
  // Tier 2: the HUD strip, between the status pill and the gear. This tier is
  // for short viewports where the crest-to-Play gap cannot host the control,
  // so the pill and gear set the bounds; `fits` then re-checks every control.
  const stripLeft = r.statusPill.x + r.statusPill.w + FULL_GAP;
  const stripRight = r.gearBtn.x - FULL_GAP;
  for (const [fw, fh] of FULL_SIZES) {
    if (fh > r.hudTop.h) continue;
    if (stripRight - stripLeft < fw) break;
    const rect: Rect = {
      x: stripLeft + Math.floor((stripRight - stripLeft - fw) / 2),
      y: r.hudTop.y + Math.floor((r.hudTop.h - fh) / 2),
      w: fw,
      h: fh,
    };
    if (fits(rect)) return { crest, play, full: rect };
  }
  // Tier 3: below the gear and crest, above Play.
  const below = Math.max(r.gearBtn.y + r.gearBtn.h, crest.y + crest.h) + FULL_GAP;
  for (const [fw, fh] of FULL_SIZES) {
    const rect = centered(below, fw, fh);
    if (below + fh <= play.y - FULL_GAP && fits(rect)) return { crest, play, full: rect };
  }
  // Tier 4: cramped layouts (small tablets at large UI scale) have no free gap
  // above Play. Place the control beside Play, or below it inside the dock,
  // at the smallest caption-fitting size; no overlap, on screen.
  const clear = (rect: Rect): boolean =>
    obstacles.every((other) => !overlap(rect, other)) && onScreen(rect);
  const dockBottom = vp.uiH - FULL_GAP;
  const spots: readonly (readonly [number, number])[] = [
    // Below Play, inside the dock: always free of the HUD strip, so it is the
    // first spot tried when the pill and gear leave no column room.
    [Math.floor((vp.uiW - FULL_MIN_W) / 2), play.y + play.h + FULL_GAP],
    // Right column, inside the dock.
    [vp.uiW - FULL_MIN_W - FULL_GAP, play.y],
    // Left column, inside the dock.
    [FULL_GAP, play.y],
  ];
  for (const [fx, fy] of spots) {
    const rect: Rect = {
      x: Math.max(0, fx),
      y: Math.max(0, fy),
      w: FULL_MIN_W,
      h: Math.max(FULL_MIN_H, FULL_BTN_H),
    };
    if (rect.y + rect.h <= dockBottom && clear(rect)) return { crest, play, full: rect };
  }
  return { crest, play, full: null };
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
  let fullRect = initial.full;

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
      // The control can move to another tier and change size; rebuild it when
      // the rect changed rather than moving a widget of the old size.
      const same =
        fullRect === r.full ||
        (fullRect !== null &&
          r.full !== null &&
          fullRect.x === r.full.x &&
          fullRect.y === r.full.y &&
          fullRect.w === r.full.w &&
          fullRect.h === r.full.h);
      if (same) return;
      fullRect = r.full;
      full?.destroy();
      full = buildFull();
      full?.setVisible(visible);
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
