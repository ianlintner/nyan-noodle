import { NATIVE_HEIGHT, NATIVE_WIDTH, PREP_PORTRAIT_HEIGHT, PREP_PORTRAIT_WIDTH } from '../config';

/** One Prep control's native-space size, used by the phone-geometry tests. */
export interface PrepControlSize {
  name: string;
  /** Native-space width/height (before the viewport zoom). */
  w: number;
  h: number;
  primary: boolean;
  cssW: number;
  cssH: number;
}

export interface PrepLayout {
  width: number;
  height: number;
  /** Font scale for primary button labels. */
  primaryTextScale: 1 | 2;
  controls: readonly { name: string; w: number; h: number; primary: boolean }[];
}

/**
 * Classic Prep geometry. Landscape keeps the 480x270 frame but with controls
 * sized for phone zooms (0.67 at 320px wide, 1.18 at 568px tall); portrait
 * uses a 320x568 frame so the canvas fills the phone and controls stay
 * >=44 native px. No invisible hit-area padding is relied on: these are the
 * drawn button faces, and `createButton` only pads hit areas into free space.
 */
export const PREP_LANDSCAPE: PrepLayout = {
  width: NATIVE_WIDTH,
  height: NATIVE_HEIGHT,
  primaryTextScale: 1,
  controls: [
    { name: 'help', w: 36, h: 36, primary: false },
    { name: 'menu toggle', w: 44, h: 32, primary: true },
    { name: 'price -', w: 28, h: 32, primary: true },
    { name: 'price +', w: 28, h: 32, primary: true },
    { name: 'buy stock', w: 44, h: 32, primary: true },
    { name: 'pantry', w: 140, h: 32, primary: true },
    { name: 'upgrades', w: 96, h: 34, primary: true },
    { name: 'title', w: 64, h: 34, primary: true },
    { name: 'open shop', w: 128, h: 34, primary: true },
  ],
};

export const PREP_PORTRAIT: PrepLayout = {
  width: PREP_PORTRAIT_WIDTH,
  height: PREP_PORTRAIT_HEIGHT,
  primaryTextScale: 2,
  controls: [
    { name: 'help', w: 26, h: 26, primary: false },
    { name: 'menu toggle', w: 64, h: 44, primary: true },
    { name: 'price -', w: 48, h: 44, primary: true },
    { name: 'price +', w: 48, h: 44, primary: true },
    { name: 'buy stock', w: 92, h: 44, primary: true },
    { name: 'pantry', w: 288, h: 44, primary: true },
    { name: 'upgrades', w: 150, h: 44, primary: true },
    { name: 'title', w: 150, h: 44, primary: true },
    { name: 'open shop', w: 304, h: 44, primary: true },
  ],
};

/** Effective (CSS-pixel) sizes of every Prep control at a given viewport zoom. */
export function prepEffectiveSizes(layout: PrepLayout, zoom: number): PrepControlSize[] {
  return layout.controls.map((c) => ({ ...c, cssW: c.w * zoom, cssH: c.h * zoom }));
}
