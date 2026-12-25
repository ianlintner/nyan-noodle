import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';
import { colourCount } from './pngPixels';
import { inflateSync } from 'node:zlib';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// prettier-ignore
type Png = { width: number; height: number; pixel: (x: number, y: number) => [number, number, number] };

/** Decode a non-interlaced 8-bit RGB/RGBA PNG, including all filter types. */
function decodePng(buf: Buffer): Png {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('Not a PNG');
  let off = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const idat: Buffer[] = [];
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || (data[9] !== 6 && data[9] !== 2) || data[12] !== 0) {
        throw new Error('Unsupported PNG variant');
      }
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? out[y * stride + i - channels]! : 0;
      const b = y > 0 ? out[(y - 1) * stride + i]! : 0;
      const c = i >= channels && y > 0 ? out[(y - 1) * stride + i - channels]! : 0;
      let value = line[i]!;
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`);
      out[y * stride + i] = value & 0xff;
    }
  }
  return {
    width,
    height,
    pixel: (x: number, y: number) => {
      const i = y * stride + x * channels;
      return [out[i]!, out[i + 1]!, out[i + 2]!];
    },
  };
}

const hexRgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const CART_ROOM = { w: 224, h: 256 };

const BASE_PATH = process.env.E2E_BASE_PATH ?? '/';
const BASE = BASE_PATH;
/** Cart zoom from the G1.2 reference table, keyed by viewport label. */
const CART_ZOOM: Record<string, number> = {
  'phone-portrait': 5,
  'phone-android': 3,
  'phone-landscape': 3,
  'tablet-portrait': 4,
  'desktop-1366': 2,
  'desktop-1920': 3,
  'desktop-2560': 5,
};
/** Same table keyed by the rotation test's size steps (DPR stays 3). */
const CART_ZOOM_BY_SIZE: Record<string, number> = {
  '844x390': 3,
  '390x844': 5,
  '1366x768': 4,
  '360x640': 3,
  '1920x1080': 5,
  '820x1180': 3,
  '2560x1440': 7,
};

type Rect = { x: number; y: number; w: number; h: number };
// prettier-ignore
type Vp = { devW: number; devH: number; effDpr: number; uiZoom: number; family: string; stage: Rect; counter: Rect };
// prettier-ignore
type Hook = { sceneStarts: number; cameraZoom: () => number; cameraScroll: () => { x: number; y: number }; uiCamera: () => { zoom: number; scrollX: number; scrollY: number; active: string[] }; viewport: () => Vp };
type WindowHooks = { __nyanV2?: Hook; __nyan?: unknown; __nyanSession?: unknown };

async function open(
  browser: Browser,
  testInfo: TestInfo,
  ref: (typeof REFERENCE_VIEWPORTS)[number],
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}?v2=1`);
  await page.waitForFunction(
    () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}

/** Coverage in CSS px, computed from the actual canvas rect and visual viewport. */
type Coverage = { ratio: number; edges: number[]; cssW: number; cssH: number; dpr: number; vp: Vp };
async function coverage(page: Page): Promise<Coverage> {
  return page.evaluate(() => {
    const w = window as unknown as WindowHooks;
    const vp = w.__nyanV2!.viewport();
    const vvW = window.visualViewport?.width ?? window.innerWidth;
    const vvH = window.visualViewport?.height ?? window.innerHeight;
    const rect = document.querySelector('canvas')!.getBoundingClientRect();
    const ratio = (rect.width * rect.height) / (vvW * vvH);
    const edges = [rect.left, rect.top, vvW - rect.right, vvH - rect.bottom].map(Math.abs);
    return { ratio, edges, cssW: rect.width, cssH: rect.height, dpr: window.devicePixelRatio, vp };
  });
}

/** Backing store must be round(css * dpr) at full resolution, regardless of the model. */
async function expectFullResCanvas(page: Page, cssW: number, cssH: number): Promise<void> {
  const measured = await coverage(page);
  for (const edge of measured.edges) expect(edge).toBeLessThanOrEqual(1);
  expect(measured.ratio).toBeGreaterThanOrEqual(0.995);
  expect([measured.cssW, measured.cssH]).toEqual([cssW, cssH]);
  const canvas = await page.locator('canvas').evaluate((el) => ({
    width: (el as HTMLCanvasElement).width,
    height: (el as HTMLCanvasElement).height,
  }));
  const rawW = Math.round(cssW * measured.dpr);
  const rawH = Math.round(cssH * measured.dpr);
  // Above the 8.3M device-pixel budget the model halves resolution on purpose.
  const factor = rawW * rawH > 8_300_000 ? 0.5 : 1;
  expect([canvas.width, canvas.height]).toEqual([
    Math.round(cssW * measured.dpr * factor),
    Math.round(cssH * measured.dpr * factor),
  ]);
  expect([canvas.width, canvas.height]).toEqual([measured.vp.devW, measured.vp.devH]);
}

/**
 * Sample the rendered room from the screenshot. Expected screen position is
 * derived from the camera hook (stage - scroll * Z), not from WorldScene code,
 * so a misplaced or magnified room fails the assertion.
 */
async function expectRoomPixels(page: Page): Promise<void> {
  const shot = decodePng(await page.screenshot({ scale: 'device' }));
  const hook = await page.evaluate(() => {
    const h = (window as unknown as WindowHooks).__nyanV2!;
    const cam = { zoom: h.cameraZoom(), scroll: h.cameraScroll(), vp: h.viewport() };
    return cam;
  });
  const { zoom, scroll, vp } = hook;
  const left = Math.floor(vp.stage.x - scroll.x * zoom);
  const top = Math.floor(vp.stage.y - scroll.y * zoom);
  // The cart floor is textured (five baked variants), not the old flat slate
  // plate: assert the room centre is no longer single-colour slate and that a
  // small patch derived from the camera hook contains several floor colours.
  const cx = left + Math.floor((CART_ROOM.w * zoom) / 2);
  const cy = top + Math.floor((CART_ROOM.h * zoom) / 2);
  const roomCentre = shot.pixel(cx, cy);
  const slate = hexRgb('#3e4456');
  const night = hexRgb('#171b36');
  expect(
    Math.abs(roomCentre[0]! - slate[0]!) <= 4 &&
      Math.abs(roomCentre[1]! - slate[1]!) <= 4 &&
      Math.abs(roomCentre[2]! - slate[2]!) <= 4,
    `room centre must not be the flat shadowSlate plate (got ${roomCentre.join(',')})`,
  ).toBe(false);
  const centrePatch = {
    x: Math.max(0, cx - 12 * zoom),
    y: Math.max(0, cy - 12 * zoom),
    w: 24 * zoom,
    h: 24 * zoom,
  };
  expect(
    colourCount(shot, centrePatch),
    'room centre is textured, not one flat colour',
  ).toBeGreaterThanOrEqual(2);
  // Beyond the room's 2-texel border, still inside the stage: night backdrop.
  const outside = shot.pixel(Math.max(0, left - 4 * zoom - 3), Math.max(0, top + 4 * zoom + 3));
  for (let i = 0; i < 3; i++) expect(Math.abs(outside[i]! - night[i]!)).toBeLessThanOrEqual(4);
  // G1.3: the counter dock is woodDark and the centred primary button is gold.
  // Sample the dock away from the button, and the button at the dock centre.
  const counter = shot.pixel(
    Math.floor(vp.counter.x + vp.counter.w / 2),
    Math.floor(vp.counter.y + vp.counter.h / 2),
  );
  const gold = hexRgb('#f2b84b');
  for (let i = 0; i < 3; i++) expect(Math.abs(counter[i]! - gold[i]!)).toBeLessThanOrEqual(4);
  const dock = shot.pixel(Math.floor(vp.counter.x + 4), Math.floor(vp.counter.y + 4));
  const wood = hexRgb('#6b3f2e');
  for (let i = 0; i < 3; i++) expect(Math.abs(dock[i]! - wood[i]!)).toBeLessThanOrEqual(4);
}

test.describe('v2 full-bleed shell', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} device-pixel canvas and no classic boot`, async ({ browser }, testInfo) => {
      const { page, context } = await open(browser, testInfo, ref);
      try {
        await expectFullResCanvas(page, ref.viewport.width, ref.viewport.height);
        const hooks = await page.evaluate(() => {
          const w = window as unknown as WindowHooks;
          return { nyan: w.__nyan, session: w.__nyanSession, starts: w.__nyanV2?.sceneStarts };
        });
        expect(hooks.nyan).toBeUndefined();
        expect(hooks.session).toBeUndefined();
        expect(hooks.starts).toBe(1);
        const camera = await page.evaluate(() => {
          const w = window as unknown as WindowHooks;
          const zoom = w.__nyanV2!.cameraZoom();
          const scroll = w.__nyanV2!.cameraScroll();
          return {
            zoom,
            scroll,
            ui: w.__nyanV2!.uiCamera(),
            uiZoom: w.__nyanV2!.viewport().uiZoom,
          };
        });
        expect(camera.zoom).toBe(CART_ZOOM[ref.label]);
        expect(Number.isInteger(camera.zoom)).toBe(true);
        expect(Number.isInteger(camera.scroll.x * camera.zoom)).toBe(true);
        expect(Number.isInteger(camera.scroll.y * camera.zoom)).toBe(true);
        // World must boot before UiScene and stay under it in the active list.
        expect(camera.ui.active.indexOf('world')).toBeLessThan(camera.ui.active.indexOf('ui'));
        expect(camera.ui.zoom).toBe(camera.uiZoom);
        expect(camera.ui.scrollX).toBe(0);
        expect(camera.ui.scrollY).toBe(0);
        await expectRoomPixels(page);
        await page.screenshot({
          path: path.join('test-results', 'v2-shell', `${ref.label}--v2-shell.png`),
          scale: 'device',
        });
      } finally {
        await context.close();
      }
    });
  }

  test('rotation re-lays out in place without restarting the scene', async ({
    browser,
  }, testInfo) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, testInfo, ref);
    try {
      for (const size of [
        { width: 844, height: 390 },
        { width: 390, height: 844 },
        { width: 1366, height: 768 },
        { width: 360, height: 640 },
        { width: 1920, height: 1080 },
        { width: 820, height: 1180 },
        { width: 2560, height: 1440 },
      ]) {
        await page.setViewportSize(size);
        await page.waitForFunction(
          ({ w, h }) => {
            const hook = (window as unknown as WindowHooks).__nyanV2!;
            const vvW = window.visualViewport?.width ?? window.innerWidth;
            const vvH = window.visualViewport?.height ?? window.innerHeight;
            return (
              Math.round(vvW) === w &&
              Math.round(vvH) === h &&
              Math.round(hook.viewport().devW) === Math.round(w * hook.viewport().effDpr)
            );
          },
          { w: size.width, h: size.height },
          { timeout: 10_000 },
        );
        await expectFullResCanvas(page, size.width, size.height);
        const after = await page.evaluate(() => {
          const h = (window as unknown as WindowHooks).__nyanV2!;
          const z = h.cameraZoom();
          const s = h.cameraScroll();
          return { starts: h.sceneStarts, z, sx: s.x * z, sy: s.y * z };
        });
        expect(after.starts).toBe(1);
        expect(after.z).toBe(CART_ZOOM_BY_SIZE[`${size.width}x${size.height}`]);
        expect(Number.isInteger(after.sx)).toBe(true);
        expect(Number.isInteger(after.sy)).toBe(true);
      }
    } finally {
      await context.close();
    }
  });

  test('fractional DPR pins the CSS box exactly (412x915@2.625)', async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 412, height: 915 },
      deviceScaleFactor: 2.625,
      hasTouch: true,
    });
    try {
      const page = await context.newPage();
      await page.goto(`${BASE}?v2=1`);
      await page.waitForFunction(
        () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      await expectFullResCanvas(page, 412, 915);
      expect(
        await page.evaluate(() => (window as unknown as WindowHooks).__nyanV2!.viewport().effDpr),
      ).toBeCloseTo(2.62621, 4);
    } finally {
      await context.close();
    }
  });

  test('grand-hall room is honoured by ?room=grand-hall', async ({ browser }, testInfo) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: ref.viewport,
      deviceScaleFactor: ref.deviceScaleFactor,
      hasTouch: ref.hasTouch,
    });
    try {
      const page = await context.newPage();
      await page.goto(`${BASE}?v2=1&room=grand-hall`);
      await page.waitForFunction(
        () => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1,
        undefined,
        { timeout: 40_000 },
      );
      const camera = await page.evaluate(() => {
        const h = (window as unknown as WindowHooks).__nyanV2!;
        return { z: h.cameraZoom(), scroll: h.cameraScroll() };
      });
      expect(camera.z).toBe(2);
      expect(camera.scroll.x).toBeCloseTo(-4.5, 5);
      expect(camera.scroll.y).toBeCloseTo(-110.5, 5);
      expect(Number.isInteger(camera.scroll.x * camera.z)).toBe(true);
      expect(Number.isInteger(camera.scroll.y * camera.z)).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('default URL boots classic and never installs the v2 hook', async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1366, height: 768 },
      deviceScaleFactor: 1,
      hasTouch: false,
    });
    try {
      const page = await context.newPage();
      await page.goto(BASE);
      await page.waitForFunction(
        () => (window as unknown as WindowHooks).__nyan !== undefined,
        undefined,
        { timeout: 40_000 },
      );
      const hooks = await page.evaluate(() => {
        const w = window as unknown as WindowHooks;
        return { nyan: w.__nyan !== undefined, v2: w.__nyanV2 };
      });
      expect(hooks.nyan).toBe(true);
      expect(hooks.v2).toBeUndefined();
    } finally {
      await context.close();
    }
  });
  test('baked font files load over HTTP at the base path', async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    try {
      const page = await context.newPage();
      const seen: Array<{ url: string; status: number }> = [];
      page.on('response', (res) => seen.push({ url: res.url(), status: res.status() }));
      await page.goto(`${BASE}?v2=1`);
      // prettier-ignore
      await page.waitForFunction(() => (window as unknown as WindowHooks).__nyanV2?.sceneStarts === 1, undefined, { timeout: 40_000 });
      for (const ext of ['png', 'xml']) {
        const hit = seen.find(
          (r) => r.url.includes(`${BASE_PATH}assets/nyan-pixel-`) && r.url.endsWith(`.${ext}`),
        );
        expect(hit, `nyan-pixel.${ext} response`).toBeDefined();
        expect(hit!.status).toBe(200);
      }
    } finally {
      await context.close();
    }
  });
});
