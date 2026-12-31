/**
 * G1.3 UI audit hook. No Phaser import: UI rects are stored here and projected
 * to CSS px on demand from the latest viewport model.
 */
import type { Insets, Rect, ViewportModel } from '../boot/viewport';

export type UiTarget = {
  id: string;
  group: string;
  zone: 'hud' | 'counter' | 'sheet' | 'world';
  uiW: number;
  uiH: number;
  cssRect: Rect;
  words: number;
};
export type UiCopy = {
  id: string;
  kind: 'card' | 'toast' | 'stamp';
  words: number;
  cssRect: Rect;
};
export type UiText = {
  id: string;
  text: string;
  capHeightUi: number;
  capHeightCss: number;
  cssRect: Rect;
  /** Parent box in the same UI screen space as cssRect, so U11 containment compares like-for-like. */
  parentRect: Rect;
};
export type UiSnapshot = {
  coverage: number;
  cssW: number;
  cssH: number;
  uiZoom: number;
  dpr: number;
  family: 'stacked' | 'side';
  safe: Insets;
  reducedMotion: boolean;
  /** Seat the counter labels were last drawn for; the running day can be a step ahead of it. */
  counterSeat: number | null;
  targets: UiTarget[];
  copy: UiCopy[];
  texts: UiText[];
};

type Target = Omit<UiTarget, 'cssRect'> & { uiRect: Rect; visible: boolean };
type Copy = Omit<UiCopy, 'cssRect'> & { uiRect: Rect; visible: boolean };
type Text = Omit<UiText, 'cssRect' | 'capHeightCss'> & { uiRect: Rect; visible: boolean };

let vp: ViewportModel | undefined;
let reducedMotion: () => boolean = () => false;
let counterSeat: number | null = null;
const targets = new Map<string, Target>();
const copies = new Map<string, Copy>();
const texts = new Map<string, Text>();

const cssRect = (r: Rect): Rect => {
  const scale = vp ? vp.uiZoom / vp.effDpr : 1;
  return { x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale };
};

/** Replace the viewport used for lazy UI -> CSS projection. */
export function syncAuditViewport(next: ViewportModel): void {
  vp = next;
}

export type AuditTargetEntry = Omit<UiTarget, 'cssRect' | 'uiW' | 'uiH' | 'visible'> & {
  uiRect: Rect;
  uiW: number;
  uiH: number;
};

/** Register (or replace) one interactive UI target by id. */
export function registerAuditTarget(entry: AuditTargetEntry): void {
  targets.set(entry.id, { ...entry, visible: true });
}

export function setAuditTargetBounds(id: string, uiRect: Rect): void {
  const t = targets.get(id);
  if (t) targets.set(id, { ...t, uiRect, uiW: uiRect.w, uiH: uiRect.h });
}

export function setAuditTargetVisible(id: string, visible: boolean): void {
  const t = targets.get(id);
  if (t) targets.set(id, { ...t, visible });
}

export function unregisterAuditTarget(id: string): void {
  targets.delete(id);
}

export function registerCopy(id: string, kind: UiCopy['kind'], words: number, uiRect: Rect): void {
  copies.set(id, { id, kind, words, uiRect, visible: true });
}

export function setCopyVisible(id: string, visible: boolean): void {
  const c = copies.get(id);
  if (c) copies.set(id, { ...c, visible });
}

export function unregisterCopy(id: string): void {
  copies.delete(id);
}

export function registerText(
  id: string,
  text: string,
  capHeightUi: number,
  uiRect: Rect,
  parentRect: Rect,
): void {
  texts.set(id, { id, text, capHeightUi, uiRect, parentRect, visible: true });
}

export function setTextVisible(id: string, visible: boolean): void {
  const t = texts.get(id);
  if (t) texts.set(id, { ...t, visible });
}

export function unregisterText(id: string): void {
  texts.delete(id);
}

/** The counter calls this once its labels are drawn, so both always belong together. */
export function setCounterSeat(seat: number | null): void {
  counterSeat = seat;
}

function snapshotCoverage(): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') return vp ? 1 : 0;
  const canvas = document.querySelector('canvas');
  if (!canvas) return 0;
  const rect = canvas.getBoundingClientRect();
  const vvW = window.visualViewport?.width ?? window.innerWidth;
  const vvH = window.visualViewport?.height ?? window.innerHeight;
  return vvW > 0 && vvH > 0 ? (rect.width * rect.height) / (vvW * vvH) : 0;
}

function snapshot(): UiSnapshot {
  const scale = vp ? vp.uiZoom / vp.effDpr : 1;
  return {
    coverage: snapshotCoverage(),
    cssW: vp?.cssW ?? 0,
    cssH: vp?.cssH ?? 0,
    uiZoom: vp?.uiZoom ?? 1,
    dpr: vp?.effDpr ?? 1,
    family: vp?.family ?? 'stacked',
    safe: vp?.safe ?? { top: 0, right: 0, bottom: 0, left: 0 },
    reducedMotion: reducedMotion(),
    counterSeat,
    targets: [...targets.values()]
      .filter((t) => t.visible)
      .map((t) => {
        const { uiRect, visible: _visible, ...rest } = t;
        return { ...rest, cssRect: cssRect(uiRect) };
      }),
    copy: [...copies.values()]
      .filter((c) => c.visible)
      .map((c) => {
        const { uiRect, visible: _visible, ...rest } = c;
        return { ...rest, cssRect: cssRect(uiRect) };
      }),
    texts: [...texts.values()]
      .filter((t) => t.visible)
      .map((t) => {
        const { uiRect, visible: _visible, ...rest } = t;
        return {
          ...rest,
          capHeightCss: t.capHeightUi * scale,
          cssRect: cssRect(uiRect),
          parentRect: cssRect(t.parentRect),
        };
      }),
  };
}

/** Install `window.__nyanUi.snapshot()`; call once at boot before scenes start. */
export function installAuditHook(isReducedMotion: () => boolean): void {
  reducedMotion = isReducedMotion;
  (window as unknown as { __nyanUi: { snapshot: () => UiSnapshot } }).__nyanUi = { snapshot };
}
