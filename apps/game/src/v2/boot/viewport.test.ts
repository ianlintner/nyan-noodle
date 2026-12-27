import { describe, expect, it } from 'vitest';
import { computeViewport, ROOM_SIZES, roomZoom, type Insets, type ViewportOpts } from './viewport';

const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
type Sizes = [number, number, number, number];
// label, cssW, cssH, dpr, family, size, effDpr, uiZoom, devW, devH, uiW, uiH, hudH,
// frameX, frameW, stage, counter — one reference viewport per row.
type Ref = [
  string,
  number,
  number,
  number,
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  Sizes,
  Sizes,
];
// prettier-ignore
const refs: Ref[] = [[
    'phone-portrait',
    390,
    844,
    3,
    'stacked',
    'phone',
    3,
    5,
    1170,
    2532,
    234,
    506,
    180,
    0,
    1170,
    [0, 180, 1170, 1339], [0, 1519, 1170, 1013]],
  ['phone-android', 360, 640, 3, 'stacked', 'phone', 3, 5, 1080, 1920, 216, 384, 180, 0, 1080, [0, 180, 1080, 972], [0, 1152, 1080, 768]],
  ['phone-landscape', 844, 390, 3, 'side', 'phone', 3, 5, 2532, 1170, 506, 234, 180, 0, 2532, [0, 180, 1266, 990], [1266, 180, 1266, 990]],
  ['tablet-portrait', 820, 1180, 2, 'stacked', 'tablet', 2, 4, 1640, 2360, 410, 590, 144, 0, 1640, [0, 144, 1640, 1272], [0, 1416, 1640, 944]],
  ['desktop-1366', 1366, 768, 1, 'side', 'desktop', 1, 2, 1366, 768, 683, 384, 72, 0, 1366, [0, 72, 886, 696], [886, 72, 480, 696]],
  ['desktop-1920', 1920, 1080, 1, 'side', 'desktop', 1, 2, 1920, 1080, 960, 540, 72, 0, 1920, [0, 72, 1440, 1008], [1440, 72, 480, 1008]],
 ['desktop-1536', 1536, 864, 1.25, 'side', 'desktop', 1.25, 3, 1920, 1080, 640, 360, 108, 0, 1920, [0, 108, 1200, 972], [1200, 108, 720, 972]],
  ['desktop-2560', 2560, 1440, 1, 'side', 'desktop', 1, 3, 2560, 1440, 853, 480, 108, 0, 2560, [0, 108, 1840, 1332], [1840, 108, 720, 1332]],
  ['ultrawide-3440', 3440, 1440, 1, 'side', 'desktop', 1, 3, 3440, 1440, 1146, 480, 108, 40, 3360, [40, 108, 2640, 1332], [2680, 108, 720, 1332]],
];

const rect = (r: { x: number; y: number; w: number; h: number }): number[] => [r.x, r.y, r.w, r.h];
const tuple = (r: Sizes): number[] => [r[0]!, r[1]!, r[2]!, r[3]!];

function expectGeometry(
  label: string,
  vp: ReturnType<typeof computeViewport>,
  e: (number | undefined)[],
  stage: Sizes,
  counter: Sizes,
): void {
  expect(vp.effDpr, `${label} effDpr`).toBeCloseTo(e[0]!, 3);
  expect(vp.uiZoom, `${label} uiZoom`).toBe(e[1]!);
  expect([vp.devW, vp.devH], `${label} device`).toEqual([e[2], e[3]]);
  if (e[4] !== undefined) expect([vp.uiW, vp.uiH], `${label} ui`).toEqual([e[4], e[5]]);
  expect(vp.hudH, label).toBe(e[6]);
  if (e[7] !== undefined) expect([vp.frameX, vp.frameW], `${label} frame`).toEqual([e[7], e[8]]);
  expect(rect(vp.stage), label).toEqual(tuple(stage));
  expect(rect(vp.counter), label).toEqual(tuple(counter));
}

describe('computeViewport reference viewports', () => {
  it.each(refs.map((r) => ({ r })))('$r.0', ({ r }) => {
    const vp = computeViewport(r[1]!, r[2]!, r[3]!, ZERO);
    expect([vp.family, vp.size], r[0]!).toEqual([r[4]!, r[5]!]);
    expectGeometry(
      r[0]!,
      vp,
      [r[6]!, r[7]!, r[8]!, r[9]!, r[10]!, r[11]!, r[12]!, r[13]!, r[14]!],
      r[15]!,
      r[16]!,
    );
  });

  it.each([
    ['cart', [5, 3, 3, 4, 2, 3, 3, 5, 5]],
    ['grand-hall', [2, 2, 2, 2, 1, 2, 2, 2, 2]],
  ] as const)('%s zoom table', (room, zooms) => {
    refs.forEach((r, i) => {
      expect(roomZoom(computeViewport(r[1]!, r[2]!, r[3]!, ZERO), room)).toBe(zooms[i]!);
    });
  });
});

// label, cssW, cssH, dpr, safe, opts, observed, effDpr, uiZoom, devW, devH, hudH, stage, counter
type Variant = [
  string,
  number,
  number,
  number,
  Partial<Insets> | undefined,
  ViewportOpts | undefined,
  { w: number; h: number } | undefined,
  number,
  number,
  number,
  number,
  number,
  Sizes,
  Sizes,
];
// prettier-ignore
const variants: Variant[] = [[
    'fractional dpr',
    412,
    915,
    2.625,
    undefined,
    undefined,
    undefined,
    2.62621,
    4,
    1082,
    2402,
    144,
    [0, 144, 1082, 1297], [0, 1441, 1082, 961]],
  ['observed fractional size', 412, 915, 2.625, undefined, undefined, { w: 1082, h: 2402 }, 2.62621, 4, 1082, 2402, 144, [0, 144, 1082, 1297], [0, 1441, 1082, 961]],
  ['4K pixel budget', 3840, 2160, 2, undefined, undefined, undefined, 1, 4, 3840, 2160, 144, [0, 144, 2880, 2016], [2880, 144, 960, 2016]],
  ['1920x1080@2 full-res', 1920, 1080, 2, undefined, undefined, undefined, 2, 4, 3840, 2160, 144, [0, 144, 2880, 2016], [2880, 144, 960, 2016]],
  ['quality low phone', 390, 844, 3, undefined, { quality: 'low' }, undefined, 1.5, 2, 585, 1266, 72, [0, 72, 585, 688], [0, 760, 585, 506]],
  ['quality low dpr 1', 1366, 768, 1, undefined, { quality: 'low' }, undefined, 1, 2, 1366, 768, 72, [0, 72, 886, 696], [886, 72, 480, 696]],
  ['largeUi', 390, 844, 3, undefined, { largeUi: true }, undefined, 3, 6, 1170, 2532, 216, [0, 216, 1170, 1303], [0, 1519, 1170, 1013]],
  ['safe top/bottom', 390, 844, 3, { top: 59, bottom: 34 }, undefined, undefined, 3, 5, 1170, 2532, 180, [0, 357, 1170, 1060], [0, 1417, 1170, 1013]],
  ['safe left/right landscape', 844, 390, 3, { left: 59, right: 59, bottom: 21 }, undefined, undefined, 3, 5, 2532, 1170, 180, [177, 180, 912, 927], [1089, 180, 1266, 927]],
  ['leftHanded landscape', 844, 390, 3, undefined, { leftHanded: true }, undefined, 3, 5, 2532, 1170, 180, [1266, 180, 1266, 990], [0, 180, 1266, 990]],
  ['leftHanded desktop', 1920, 1080, 1, undefined, { leftHanded: true }, undefined, 1, 2, 1920, 1080, 72, [480, 72, 1440, 1008], [0, 72, 480, 1008]],
  ['leftHanded ultrawide', 3440, 1440, 1, undefined, { leftHanded: true }, undefined, 1, 3, 3440, 1440, 108, [760, 108, 2640, 1332], [40, 108, 720, 1332]],
  ['leftHanded ignored stacked', 390, 844, 3, undefined, { leftHanded: true }, undefined, 3, 5, 1170, 2532, 180, [0, 180, 1170, 1339], [0, 1519, 1170, 1013]],
  ['invalid dpr', 390, 844, Number.NaN, undefined, undefined, undefined, 1, 2, 390, 844, 72, [0, 72, 390, 434], [0, 506, 390, 338]],
];

describe('computeViewport variants', () => {
  it.each(variants.map((v) => ({ v })))('$v.0', ({ v }) => {
    const vp = computeViewport(v[1]!, v[2]!, v[3]!, { ...ZERO, ...v[4]! }, v[5]!, v[6]!);
    expectGeometry(
      v[0]!,
      vp,
      [v[7]!, v[8]!, v[9]!, v[10]!, undefined, undefined, v[11]!],
      v[12]!,
      v[13]!,
    );
  });

  it('fills large screens and grows the interface in whole steps', () => {
    const sizes: [number, number, number, number][] = [
      [1440, 900, 2, 4],
      [1512, 982, 2, 4],
      [1728, 1117, 2, 4],
      [1366, 768, 1, 2],
      [1920, 1080, 1, 2],
      [2560, 1440, 1, 3],
      [3840, 2160, 1, 4],
      [3440, 1440, 1, 3],
    ];
    for (const [w, h, dpr, zoom] of sizes) {
      const vp = computeViewport(w, h, dpr, ZERO);
      expect(vp.uiZoom, `${w}x${h} uiZoom`).toBe(zoom);
      expect(vp.frameW / vp.devW, `${w}x${h} frame share`).toBeGreaterThanOrEqual(0.95);
      // Body capitals are 7 UI texels tall; CSS size = 7 * uiZoom / effDpr.
      expect((7 * vp.uiZoom) / vp.effDpr, `${w}x${h} capital CSS px`).toBeGreaterThanOrEqual(14);
    }
    // The old fixed cap left 640 CSS px empty on each side of a 16:9 4K screen.
    const uhd = computeViewport(3840, 2160, 1, ZERO);
    expect([uhd.frameX, uhd.frameW]).toEqual([0, 3840]);
    // A height-derived cap still reins in ultrawide: 40 px, not 440 px, a side.
    const wide = computeViewport(3440, 1440, 1, ZERO);
    expect([wide.frameX, wide.frameW]).toEqual([40, 3360]);
  });

  it('treats zero and negative dpr as 1', () => {
    for (const dpr of [0, -2]) {
      const vp = computeViewport(390, 844, dpr, ZERO);
      expect([vp.dpr, vp.effDpr, vp.devW, vp.devH, vp.uiZoom]).toEqual([1, 1, 390, 844, 2]);
    }
  });

  it('pins all five tier room sizes', () => {
    expect(ROOM_SIZES).toEqual({
      cart: { w: 224, h: 256 },
      stall: { w: 288, h: 288 },
      'small-shop': { w: 384, h: 352 },
      'ramen-bar': { w: 480, h: 384 },
      'grand-hall': { w: 576, h: 448 },
    });
  });
});
