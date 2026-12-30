import { NATIVE_HEIGHT, NATIVE_WIDTH, PREP_PORTRAIT_HEIGHT, PREP_PORTRAIT_WIDTH } from '../config';

/** One Prep control's native-space size, used by the phone-geometry tests. */
export interface PrepControlSize {
  name: string;
  /** Native-space width/height (before the viewport zoom). */
  w: number;
  h: number;
  primary: boolean;
  /** Font scale the scene actually passes to createButton for this control. */
  textScale: 1 | 2;
  cssW: number;
  cssH: number;
  cssText: number;
}

export interface PrepLayout {
  width: number;
  height: number;
  controls: readonly { name: string; w: number; h: number; primary: boolean; textScale: 1 | 2 }[];
}

/**
 * Classic Prep geometry, mirrored from PrepScene.drawLandscape/drawPortrait
 * and display/fullscreen.ts PREP_PLACE. Landscape keeps the 480x270 frame;
 * portrait uses a 320x568 frame so the canvas fills the phone. No invisible
 * hit-area padding is relied on: these are the drawn button faces.
 */
export const PREP_LANDSCAPE: PrepLayout = {
  width: NATIVE_WIDTH,
  height: NATIVE_HEIGHT,
  controls: [
    { name: 'help', w: 36, h: 36, primary: false, textScale: 1 },
    { name: 'full screen', w: 180, h: 28, primary: false, textScale: 1 },
    { name: 'price -', w: 24, h: 32, primary: true, textScale: 2 },
    { name: 'price +', w: 24, h: 32, primary: true, textScale: 2 },
    { name: 'buy stock', w: 72, h: 30, primary: true, textScale: 2 },
    { name: 'fill', w: 72, h: 30, primary: true, textScale: 2 },
    { name: 'pantry', w: 72, h: 30, primary: true, textScale: 2 },
    { name: 'upgrades', w: 120, h: 34, primary: true, textScale: 2 },
    { name: 'title', w: 80, h: 34, primary: true, textScale: 2 },
    { name: 'open shop', w: 180, h: 34, primary: true, textScale: 2 },
  ],
};

export const PREP_PORTRAIT: PrepLayout = {
  width: PREP_PORTRAIT_WIDTH,
  height: PREP_PORTRAIT_HEIGHT,
  controls: [
    { name: 'help', w: 26, h: 26, primary: false, textScale: 1 },
    { name: 'full screen', w: 130, h: 28, primary: false, textScale: 1 },
    { name: 'price -', w: 48, h: 44, primary: true, textScale: 2 },
    { name: 'price +', w: 48, h: 44, primary: true, textScale: 2 },
    { name: 'buy stock', w: 92, h: 44, primary: true, textScale: 2 },
    { name: 'pantry', w: 288, h: 44, primary: true, textScale: 2 },
    { name: 'upgrades', w: 150, h: 44, primary: true, textScale: 2 },
    { name: 'title', w: 150, h: 44, primary: true, textScale: 2 },
    { name: 'open shop', w: 304, h: 44, primary: true, textScale: 2 },
  ],
};

/** Effective (CSS-pixel) sizes of every Prep control at a given viewport zoom. */
export function prepEffectiveSizes(layout: PrepLayout, zoom: number): PrepControlSize[] {
  return layout.controls.map((c) => ({
    ...c,
    cssW: c.w * zoom,
    cssH: c.h * zoom,
    cssText: c.textScale * 8 * zoom,
  }));
}
