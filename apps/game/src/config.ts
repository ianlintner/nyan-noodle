/** Native layout size: 30x16.875 tiles of 16px. Scenes are laid out in these units at every screen size. */
export const NATIVE_WIDTH = 480;
export const NATIVE_HEIGHT = 270;
/** Classic Prep in portrait: a tall frame that fills a phone instead of letterboxing a 16:9 frame. */
export const PREP_PORTRAIT_WIDTH = 320;
export const PREP_PORTRAIT_HEIGHT = 568;
export const TILE_SIZE = 16;

/** Largest integer zoom (>=1) that fits the native resolution in the given viewport. */
export function computeIntegerZoom(viewportWidth: number, viewportHeight: number): number {
  const fit = Math.min(
    Math.floor(viewportWidth / NATIVE_WIDTH),
    Math.floor(viewportHeight / NATIVE_HEIGHT),
  );
  return Math.max(1, fit);
}

/**
 * Most canvas pixels drawn per native pixel. 8 is a 3840x2160 canvas (8.3 million pixels, about
 * 33 MB per colour buffer): sharp on every MacBook and on a 4K screen, and a hard ceiling for
 * anything larger, where the browser scales the canvas up.
 */
export const MAX_RENDER_SCALE = 8;

/** A slow machine is never taken below this, where small text stops being readable. */
export const MIN_RENDER_SCALE = 2;

/**
 * Give up at most this share of the width to land on a whole number of device pixels per native
 * pixel, where nothing is resampled. A bigger gap is filled instead of left as a wide border.
 */
const SNAP_TOLERANCE = 0.04;

export interface ViewportFit {
  /** CSS pixels per native pixel. */
  zoom: number;
  /** Canvas pixels per native pixel, always whole: the canvas is 480x270 times this. */
  renderScale: number;
  /** CSS size of the scaled canvas in page pixels. */
  width: number;
  height: number;
  /** Letterbox offsets: the canvas is centred in the viewport. */
  left: number;
  top: number;
  /** True when one canvas pixel is exactly one device pixel, so nothing is resampled. */
  integer: boolean;
  /** True when the viewport is taller than it is wide (phone held upright). */
  portrait: boolean;
  /** Device pixel ratio used for the fit (1 for invalid or missing ratios). */
  dpr: number;
}

/**
 * Fit the native frame into a viewport and choose how many pixels to draw it with.
 *
 * The frame fills the limiting side of the viewport. The canvas is drawn at a whole multiple of
 * the native size that is at least as fine as the display, so pixel art stays even and text is
 * sharp on Retina screens; the browser only ever scales it down slightly (or not at all).
 */
export function computeViewportFit(
  viewportWidth: number,
  viewportHeight: number,
  dpr = 1,
  maxScale = MAX_RENDER_SCALE,
  nativeWidth = NATIVE_WIDTH,
  nativeHeight = NATIVE_HEIGHT,
): ViewportFit {
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const exact = Math.max(0.1, Math.min(viewportWidth / nativeWidth, viewportHeight / nativeHeight));
  const devicePx = exact * d; // device pixels per native pixel when filling the viewport
  const whole = Math.floor(devicePx + 1e-6);
  const snap = whole >= 1 && whole / devicePx >= 1 - SNAP_TOLERANCE;
  const zoom = snap ? whole / d : exact;
  const renderScale = Math.min(maxScale, snap ? whole : Math.ceil(devicePx));
  const width = nativeWidth * zoom;
  const height = nativeHeight * zoom;
  return {
    zoom,
    renderScale,
    width,
    height,
    left: Math.max(0, Math.floor(((viewportWidth - width) / 2) * d) / d),
    top: Math.max(0, Math.floor(((viewportHeight - height) / 2) * d) / d),
    integer: snap && renderScale === whole,
    portrait: viewportHeight > viewportWidth,
    dpr: d,
  };
}

/** Current device orientation, read from the viewport at call time. */
export function isPortrait(): boolean {
  return typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
}
