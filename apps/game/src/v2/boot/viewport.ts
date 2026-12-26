/** Pure viewport model. No Phaser import: unit tests run in jsdom with plain objects. */
export type Insets = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
};
export type Rect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};
export type ViewportOpts = {
  readonly quality?: 'high' | 'low';
  readonly largeUi?: boolean;
  readonly leftHanded?: boolean;
};
export type ViewportModel = {
  readonly cssW: number;
  readonly cssH: number;
  readonly dpr: number;
  readonly effDpr: number;
  readonly devW: number;
  readonly devH: number;
  readonly safe: Insets;
  readonly uiSafe: Insets;
  readonly family: 'stacked' | 'side';
  readonly size: 'phone' | 'tablet' | 'desktop';
  readonly uiZoom: number;
  readonly uiW: number;
  readonly uiH: number;
  readonly hudH: number;
  readonly frameX: number;
  readonly frameW: number;
  readonly uiFrameX: number;
  readonly uiFrameW: number;
  readonly stage: Rect;
  readonly counter: Rect;
  readonly quality: 'high' | 'low';
  readonly largeUi: boolean;
  readonly leftHanded: boolean;
};

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const PIXEL_BUDGET = 8_300_000;

/**
 * Closed-form device-pixel viewport: the backing store is sized in whole device pixels,
 * UI uses integer zoom steps, and the ultrawide frame is centred at 2560 device px.
 * Mirroring for left-handed layouts happens here only; consumers use stage/counter as-is.
 */
export function computeViewport(
  cssW: number,
  cssH: number,
  dpr: number,
  safe: Insets,
  opts: ViewportOpts = {},
  observedDevSize?: { readonly w: number; readonly h: number },
): ViewportModel {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const rawW =
    observedDevSize && observedDevSize.w > 0
      ? Math.round(observedDevSize.w)
      : Math.round(cssW * ratio);
  const rawH =
    observedDevSize && observedDevSize.h > 0
      ? Math.round(observedDevSize.h)
      : Math.round(cssH * ratio);
  const halve = rawW * rawH > PIXEL_BUDGET || (opts.quality === 'low' && ratio >= 2);
  const effDpr = halve ? ratio / 2 : rawW / cssW;
  const devW = halve ? Math.round(cssW * effDpr) : rawW;
  const devH = halve ? Math.round(cssH * effDpr) : rawH;

  const family = cssH > cssW ? 'stacked' : 'side';
  const minDim = Math.min(cssW, cssH);
  const maxDim = Math.max(cssW, cssH);
  const size = minDim < 600 ? 'phone' : minDim < 1024 && maxDim < 1300 ? 'tablet' : 'desktop';

  const k = size === 'phone' ? 1.5 : cssH >= 1300 ? 3 : 2;
  const uiZoom = Math.max(1, Math.round(effDpr * k)) + (opts.largeUi ? 1 : 0);
  const uiW = Math.floor(devW / uiZoom);
  const uiH = Math.floor(devH / uiZoom);

  const sT = Math.round(safe.top * effDpr);
  const sR = Math.round(safe.right * effDpr);
  const sB = Math.round(safe.bottom * effDpr);
  const sL = Math.round(safe.left * effDpr);
  const uiSafe: Insets = {
    top: Math.ceil(sT / uiZoom),
    right: Math.ceil(sR / uiZoom),
    bottom: Math.ceil(sB / uiZoom),
    left: Math.ceil(sL / uiZoom),
  };

  const frameW = Math.min(devW, Math.round(2560 * effDpr));
  const frameX = Math.floor((devW - frameW) / 2);
  const hudH = 36 * uiZoom;
  const spanH = Math.max(1, devH - sT - sB - hudH);

  let stage: Rect;
  let counter: Rect;
  if (family === 'stacked') {
    const counterH = Math.round(devH * 0.4);
    const spanW = Math.max(1, devW - sL - sR);
    stage = { x: sL, y: sT + hudH, w: spanW, h: Math.max(1, devH - sT - sB - hudH - counterH) };
    counter = { x: sL, y: devH - sB - counterH, w: spanW, h: counterH };
  } else {
    const counterW = size === 'phone' ? Math.round(frameW * 0.5) : 240 * uiZoom;
    const stageW = Math.max(1, frameW - sL - sR - counterW);
    const left = Boolean(opts.leftHanded);
    stage = {
      x: frameX + sL + (left ? counterW : 0),
      y: sT + hudH,
      w: left ? Math.max(1, frameW - sL - sR - counterW) : stageW,
      h: spanH,
    };
    counter = {
      x: frameX + sL + (left ? 0 : frameW - sL - sR - counterW),
      y: sT + hudH,
      w: counterW,
      h: spanH,
    };
  }

  return {
    cssW,
    cssH,
    dpr: ratio,
    effDpr,
    devW,
    devH,
    safe,
    uiSafe,
    family,
    size,
    uiZoom,
    uiW,
    uiH,
    hudH,
    frameX,
    frameW,
    uiFrameX: Math.floor(frameX / uiZoom),
    uiFrameW: Math.floor(frameW / uiZoom),
    stage,
    counter,
    quality: opts.quality === 'low' ? 'low' : 'high',
    largeUi: Boolean(opts.largeUi),
    leftHanded: Boolean(opts.leftHanded),
  };
}

/** Room bounds in texels, for camera fitting; no Phaser dependency. */
export const ROOM_SIZES = {
  cart: { w: 224, h: 256 },
  stall: { w: 288, h: 288 },
  'small-shop': { w: 384, h: 352 },
  'ramen-bar': { w: 480, h: 384 },
  'grand-hall': { w: 576, h: 448 },
} as const;
export type RoomId = keyof typeof ROOM_SIZES;

export function roomZoom(vp: ViewportModel, room: RoomId): number {
  const bounds = ROOM_SIZES[room];
  const fit = Math.min(Math.floor(vp.stage.w / bounds.w), Math.floor(vp.stage.h / bounds.h));
  const minZ = Math.ceil((20 * vp.effDpr) / 32);
  return Math.max(1, fit, minZ);
}
