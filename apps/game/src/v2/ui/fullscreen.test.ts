import { describe, expect, it, vi } from 'vitest';
import { NO_INSETS, computeViewport } from '../boot/viewport';
import { layout } from './layout/table';
import {
  FULL_BTN_H,
  FULL_BTN_W,
  FULL_GAP,
  FULL_MIN_W,
  fullLabelFits,
  titleLayout,
} from './TitleOverlay';
import { fullscreenAvailable, isFullscreen, toggleFullscreen, watchFullscreen } from './fullscreen';

const setFullscreenElement = (element: Element | null): void => {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: element });
};

describe('title full-screen control', () => {
  it('places a labelled control between the crest and Play on desktop', () => {
    for (const [w, h, dpr] of [
      [1440, 900, 2],
      [1512, 982, 2],
      [1728, 1117, 2],
      [1366, 768, 1],
      [1920, 1080, 1],
      [2560, 1440, 1],
      [3840, 2160, 1],
      [3440, 1440, 1],
    ] as const) {
      const vp = computeViewport(w, h, dpr, NO_INSETS);
      const t = titleLayout(vp);
      expect(t.full, `${w}x${h} full button`).not.toBeNull();
      const full = t.full!;
      expect([full.w, full.h]).toEqual([FULL_BTN_W, FULL_BTN_H]);
      expect(full.y).toBeGreaterThanOrEqual(t.crest.y + t.crest.h);
      expect(full.y + full.h).toBeLessThan(t.play.y);
      expect(Math.abs(full.x + full.w / 2 - vp.uiW / 2)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the control clear of every other title control across the non-phone range', () => {
    // Regression: the button must not silently vanish when the crest-to-Play
    // gap is tight (1024x600 at DPR 1.25 or with largeUi, 1366x768 with
    // largeUi). It falls back to the HUD strip or docks beside Play instead.
    const vp = (w: number, h: number, dpr: number, largeUi = false) =>
      computeViewport(w, h, dpr, NO_INSETS, largeUi ? { largeUi: true } : {});
    const cases = [
      [1024, 600, 1, false],
      [1024, 600, 1.25, false],
      [1024, 600, 1, true],
      [1280, 720, 1, false],
      [1366, 700, 1, false],
      [1366, 768, 1, true],
      [1600, 900, 1, false],
      [1920, 1080, 1, true],
      [1920, 1200, 1, false],
      [2560, 1080, 1, false],
      [3440, 1440, 1, false],
      [3840, 2160, 1, false],
      [3840, 2160, 1, true],
    ] as const;
    for (const [w, h, dpr, largeUi] of cases) {
      const model = vp(w, h, dpr, largeUi);
      const t = titleLayout(model);
      const label = `${w}x${h}@${dpr}${largeUi ? '+largeUi' : ''} full button`;
      expect(t.full, label).not.toBeNull();
      const full = t.full!;
      // On screen, clear of the status pill, gear, crest and Play (no overlap;
      // at least FULL_GAP apart unless the space is truly cramped).
      const others = [t.crest, t.play, layout(model).statusPill, layout(model).gearBtn];
      for (const other of others) {
        const apart =
          full.x >= other.x + other.w ||
          other.x >= full.x + full.w ||
          full.y >= other.y + other.h ||
          other.y >= full.y + full.h;
        expect(apart, `${label} overlaps ${JSON.stringify(other)}`).toBe(true);
      }
      expect(full.w, `${label} width`).toBeGreaterThanOrEqual(FULL_MIN_W);
      expect(full.h, `${label} height`).toBeGreaterThanOrEqual(32);
      expect(full.x).toBeGreaterThanOrEqual(0);
      expect(full.y).toBeGreaterThanOrEqual(0);
      expect(full.x + full.w).toBeLessThanOrEqual(model.uiW);
      expect(full.y + full.h).toBeLessThanOrEqual(model.uiH);
    }
  });

  it('keeps the longest caption inside its skin at every size the control uses', () => {
    // createPrimaryButton draws the label at x + floor(w/2) - 3*(len-1) and the
    // glyphs span 6*len - 1, so a 97-wide skin overflowed "Exit full screen" by
    // 1 px. Every rect the layout returns must contain the label box.
    expect(fullLabelFits(97)).toBe(false);
    expect(fullLabelFits(FULL_MIN_W)).toBe(true);
    for (const [w, h, dpr, largeUi] of [
      [1366, 768, 1, false],
      [1024, 600, 1.25, false],
      [600, 600, 1, true],
      [820, 1180, 2, false],
      [3840, 2160, 1, false],
    ] as const) {
      const vp = computeViewport(w, h, dpr, NO_INSETS, largeUi ? { largeUi: true } : {});
      const full = titleLayout(vp).full!;
      expect(fullLabelFits(full.w), `${w}x${h}@${dpr} label inside its skin`).toBe(true);
      expect(full.w).toBeGreaterThanOrEqual(FULL_MIN_W);
    }
  });

  it('never throws and never overlaps when no tier fits a cramped window', () => {
    // Regression: ?largeUi=1 in a small non-phone window at reduced DPR (browser
    // zoom-out) left the dock with no free pixel, and the layout threw out of
    // UiScene.create/resize. The optional control must degrade to full: null
    // with crest and Play intact; the other controls must stay clear of it.
    const cases = [
      [1024, 600, 0.75, true],
      [800, 600, 0.75, true],
      [600, 600, 0.75, true],
      [600, 600, 1, true],
      [1024, 600, 0.5, true],
      [600, 600, 0.5, false],
    ] as const;
    let omitted = 0;
    for (const [w, h, dpr, largeUi] of cases) {
      const model = computeViewport(w, h, dpr, NO_INSETS, largeUi ? { largeUi: true } : {});
      const label = `${w}x${h}@${dpr}${largeUi ? '+largeUi' : ''}`;
      let t!: ReturnType<typeof titleLayout>;
      expect(() => {
        t = titleLayout(model);
      }, label).not.toThrow();
      // Crest and Play always exist and sit on screen.
      expect(t.crest.w, `${label} crest`).toBeGreaterThan(0);
      expect(t.crest.y + t.crest.h).toBeLessThanOrEqual(model.uiH);
      expect(t.play.x).toBeGreaterThanOrEqual(0);
      expect(t.play.x + t.play.w).toBeLessThanOrEqual(model.uiW);
      if (t.full === null) {
        omitted += 1;
        continue;
      }
      const full = t.full;
      const r = layout(model);
      for (const other of [t.crest, t.play, r.statusPill, r.gearBtn]) {
        const apart =
          full.x >= other.x + other.w ||
          other.x >= full.x + full.w ||
          full.y >= other.y + other.h ||
          other.y >= full.y + full.h;
        expect(apart, `${label} overlaps ${JSON.stringify(other)}`).toBe(true);
      }
    }
    // The cramped reduced-DPR largeUi windows omit the control (settings keeps
    // its own full-screen entry), proving the null branch is what is covered.
    expect(omitted).toBeGreaterThan(0);
  });

  it('shrinks the crest rather than drawing it over Play in a short wide window', () => {
    // A wide window at a large UI scale can be only ~200 UI px tall; the crest
    // (decoration) must yield to the dock, not overlap Play.
    for (const [w, h, dpr, largeUi] of [
      [1340, 600, 1, true],
      [1280, 600, 0.67, true],
      [1920, 1080, 1, true],
    ] as const) {
      const model = computeViewport(w, h, dpr, NO_INSETS, largeUi ? { largeUi: true } : {});
      const t = titleLayout(model);
      const overlap =
        t.crest.x < t.play.x + t.play.w &&
        t.play.x < t.crest.x + t.crest.w &&
        t.crest.y < t.play.y + t.play.h &&
        t.play.y < t.crest.y + t.crest.h;
      expect(overlap, `${w}x${h}@${dpr}+largeUi crest over Play`).toBe(false);
      expect(t.crest.h).toBeGreaterThan(0);
    }
  });

  it('uses the HUD strip between the status pill and the gear when the crest gap is short', () => {
    // A short viewport where the crest-to-Play gap cannot host the control, so
    // it moves into the HUD strip, clear of the pill and gear.
    const vp = computeViewport(900, 600, 1, NO_INSETS, { largeUi: true });
    const r = layout(vp);
    const t = titleLayout(vp);
    const full = t.full!;
    expect(full).not.toBeNull();
    expect(full.y + full.h).toBeLessThanOrEqual(r.hudTop.y + r.hudTop.h);
    expect(full.x).toBeGreaterThanOrEqual(r.statusPill.x + r.statusPill.w + FULL_GAP);
    expect(full.x + full.w).toBeLessThanOrEqual(r.gearBtn.x - FULL_GAP);
    expect(full.y).toBeGreaterThanOrEqual(r.hudTop.y);
  });

  it('leaves the two reference phone layouts alone', () => {
    for (const [w, h] of [
      [390, 664],
      [750, 342],
    ] as const) {
      expect(titleLayout(computeViewport(w, h, 3, NO_INSETS)).full).toBeNull();
    }
  });

  it('reads full screen from the parent frame and leaves it there', () => {
    const parentDoc = {
      fullscreenElement: {} as Element,
      exitFullscreen: vi.fn(() => Promise.resolve()),
    } as unknown as Document;
    const original = Object.getOwnPropertyDescriptor(window, 'parent');
    Object.defineProperty(window, 'parent', { configurable: true, value: { document: parentDoc } });
    const root = document.documentElement;
    const request = vi.fn(() => Promise.resolve());
    const originalRequest = root.requestFullscreen;
    Object.defineProperty(root, 'requestFullscreen', { configurable: true, value: request });
    try {
      setFullscreenElement(null);
      expect(isFullscreen()).toBe(true);
      toggleFullscreen();
      expect(parentDoc.exitFullscreen).toHaveBeenCalledTimes(1);
      expect(request).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(root, 'requestFullscreen', {
        configurable: true,
        value: originalRequest,
      });
      if (original) Object.defineProperty(window, 'parent', original);
      setFullscreenElement(null);
    }
  });

  it('enters full screen on this document when no ancestor owns it', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'parent');
    Object.defineProperty(window, 'parent', { configurable: true, value: window });
    const root = document.documentElement;
    const request = vi.fn(() => Promise.resolve());
    const originalRequest = root.requestFullscreen;
    Object.defineProperty(root, 'requestFullscreen', { configurable: true, value: request });
    try {
      setFullscreenElement(null);
      expect(isFullscreen()).toBe(false);
      toggleFullscreen();
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(root, 'requestFullscreen', {
        configurable: true,
        value: originalRequest,
      });
      if (original) Object.defineProperty(window, 'parent', original);
    }
  });

  it('offers the button only where the browser allows full screen', () => {
    const original = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
    try {
      expect(fullscreenAvailable()).toBe(true);
    } finally {
      if (original) Object.defineProperty(document, 'fullscreenEnabled', original);
      else Reflect.deleteProperty(document, 'fullscreenEnabled');
    }
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
    try {
      expect(fullscreenAvailable()).toBe(false);
    } finally {
      if (original) Object.defineProperty(document, 'fullscreenEnabled', original);
      else Reflect.deleteProperty(document, 'fullscreenEnabled');
    }
  });

  it('watches every document in the frame chain and stops when unwatched', () => {
    // The hub can change full screen from its own document, so the watcher must
    // listen on the parent document (not only this one) and deliver each event
    // once, before cleanup, and nothing after cleanup.
    const parentDoc = document.implementation.createHTMLDocument('hub');
    const original = Object.getOwnPropertyDescriptor(window, 'parent');
    Object.defineProperty(window, 'parent', { configurable: true, value: { document: parentDoc } });
    try {
      const callback = vi.fn();
      const unwatch = watchFullscreen(callback);
      // Watch calls back once immediately so a rebuilt button shows the
      // current mode without waiting for an event.
      expect(callback).toHaveBeenCalledTimes(1);
      parentDoc.dispatchEvent(new Event('fullscreenchange'));
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(callback).toHaveBeenCalledTimes(3);
      unwatch();
      parentDoc.dispatchEvent(new Event('fullscreenchange'));
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(callback).toHaveBeenCalledTimes(3);
    } finally {
      if (original) Object.defineProperty(window, 'parent', original);
    }
  });
});
