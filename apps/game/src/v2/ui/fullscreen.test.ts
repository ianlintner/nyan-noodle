import { describe, expect, it, vi } from 'vitest';
import { NO_INSETS, computeViewport } from '../boot/viewport';
import { FULL_BTN_H, FULL_BTN_W, titleLayout } from './TitleOverlay';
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

  it('keeps the control across the whole non-phone size range', () => {
    // Regression: the button must not silently vanish when the crest-to-Play
    // gap is tight, e.g. the shortest desktop/tablet viewports we support.
    for (const [w, h, dpr] of [
      [1024, 600, 1],
      [1280, 720, 1],
      [1366, 700, 1],
      [1600, 900, 1],
      [1920, 1200, 1],
      [2560, 1080, 1],
      [3440, 1440, 1],
      [3840, 2160, 1],
    ] as const) {
      const vp = computeViewport(w, h, dpr, NO_INSETS);
      const t = titleLayout(vp);
      expect(t.full, `${w}x${h} full button`).not.toBeNull();
      expect(t.full!.y + t.full!.h).toBeLessThan(t.play.y);
    }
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
      const callback = vi.fn();
      const unwatch = watchFullscreen(callback);
      parent.dispatchEvent(new Event('fullscreenchange'));
      expect(callback).toHaveBeenCalled();
      unwatch();
      parent.dispatchEvent(new Event('fullscreenchange'));
      expect(callback).toHaveBeenCalledTimes(1);
    } finally {
      if (original) Object.defineProperty(document, 'fullscreenEnabled', original);
      else Reflect.deleteProperty(document, 'fullscreenEnabled');
    }
  });
});
