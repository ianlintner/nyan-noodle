import { expect, test, type Browser, type Page } from '@playwright/test';
import { bypassCoach } from './coachBypass';

/**
 * Large and Retina screens: the classic game must fill the window, draw enough pixels for the
 * display, keep text readable and keep pointer input lined up with what is drawn, including
 * after entering full screen or moving to a display with another pixel ratio.
 */
interface TextLike {
  type: string;
  text?: string;
  visible: boolean;
  scaleX: number;
  cameraFilter: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  originX?: number;
  originY?: number;
  list?: TextLike[];
  style?: { fontSize: string };
}
interface HdWindow {
  __nyan: {
    canvas: HTMLCanvasElement;
    registry: { get(key: string): unknown };
    scene: {
      getScenes(active: boolean): {
        cameras: { cameras: { id: number; zoom: number }[] };
        children: { list: TextLike[] };
      }[];
    };
  };
  __nyanService: {
    ticketScreen(i: number): { x: number; y: number };
    activeIdx(): number;
    stage(): string;
    setBrothHeat(heat: number): void;
    stopNoodles(): void;
  };
}

/** Largest canvas the game may allocate: one 4K frame. */
const MAX_BACKING_WIDTH = 3840;
const MIN_TEXT_CSS_PX = 14;

const SCREENS = [
  { label: 'MacBook Air window', width: 1440, height: 790, dpr: 2 },
  { label: 'MacBook Air full screen', width: 1440, height: 900, dpr: 2 },
  { label: 'MacBook Pro 14', width: 1512, height: 982, dpr: 2 },
  { label: 'MacBook Pro 16', width: 1728, height: 1117, dpr: 2 },
  { label: 'HD laptop window', width: 1366, height: 658, dpr: 1 },
  { label: 'HD laptop full screen', width: 1366, height: 768, dpr: 1 },
  { label: 'Full HD window', width: 1920, height: 970, dpr: 1 },
  { label: 'Full HD', width: 1920, height: 1080, dpr: 1 },
  { label: 'QHD', width: 2560, height: 1440, dpr: 1 },
  { label: '4K', width: 3840, height: 2160, dpr: 1, titleOnly: true },
  { label: '4K at 2x', width: 3840, height: 2160, dpr: 2, titleOnly: true },
  { label: 'ultrawide', width: 3440, height: 1440, dpr: 1 },
  // The game's box inside the hub cabinet on a 1366x768 laptop.
  { label: 'cabinet on an HD laptop', width: 905, height: 509, dpr: 1 },
] as const;

async function openTitle(
  browser: Browser,
  baseURL: string,
  screen: { width: number; height: number; dpr: number; adaptive?: boolean },
): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: screen.width, height: screen.height },
    deviceScaleFactor: screen.dpr,
  });
  const page = await context.newPage();
  await bypassCoach(page);
  // The test machine draws in software; keep full sharpness except where the adaptive
  // fallback itself is under test, which must not need ?sharp=full to be covered.
  await page.goto(screen.adaptive ? '/' : '/?sharp=full');
  await ready(page, 'titleReady');
  return page;
}

const ready = (page: Page, key: string) =>
  page.waitForFunction(
    (k) => (window as unknown as Partial<HdWindow>).__nyan?.registry.get(k) === true,
    key,
  );

const measure = (page: Page) =>
  page.evaluate(() => {
    const game = (window as unknown as HdWindow).__nyan;
    const rect = game.canvas.getBoundingClientRect();
    const texts: { text: string; px: number }[] = [];
    for (const scene of game.scene.getScenes(true)) {
      const visit = (o: TextLike, scale: number): void => {
        if (!o.visible) return;
        o.list?.forEach((child) => visit(child, scale * o.scaleX));
        if (o.type !== 'Text' || !o.text) return;
        const cam = scene.cameras.cameras.find((c) => (o.cameraFilter & c.id) === 0);
        if (!cam) return;
        const canvasPx = parseFloat(o.style!.fontSize) * scale * o.scaleX * cam.zoom;
        texts.push({ text: o.text, px: (canvasPx * rect.width) / game.canvas.width });
      };
      scene.children.list.forEach((o) => visit(o, 1));
    }
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      backing: game.canvas.width,
      dpr: window.devicePixelRatio,
      view: { width: window.innerWidth, height: window.innerHeight },
      smallest: texts.sort((a, b) => a.px - b.px)[0]!,
    };
  });

async function expectGoodFit(page: Page): Promise<void> {
  const m = await measure(page);
  const best = Math.min(m.view.width, (m.view.height * 16) / 9);
  expect(m.width, 'canvas fills the limiting side of the window').toBeGreaterThanOrEqual(
    best * 0.96,
  );
  expect(m.width).toBeLessThanOrEqual(m.view.width + 0.5);
  expect(m.height).toBeLessThanOrEqual(m.view.height + 0.5);
  expect(Math.abs(m.left * 2 + m.width - m.view.width), 'centred').toBeLessThanOrEqual(2);
  expect(Math.abs(m.top * 2 + m.height - m.view.height), 'centred').toBeLessThanOrEqual(2);
  expect(m.backing, 'enough canvas pixels for the display').toBeGreaterThanOrEqual(
    Math.min(MAX_BACKING_WIDTH, Math.floor(m.width * m.dpr)),
  );
  expect(m.backing, 'canvas memory stays capped').toBeLessThanOrEqual(MAX_BACKING_WIDTH);
  expect(m.smallest.px, `smallest text "${m.smallest.text}"`).toBeGreaterThanOrEqual(
    MIN_TEXT_CSS_PX,
  );
}

/** Change the window size and pixel ratio of a running page, as a screen change does. */
async function moveTo(page: Page, width: number, height: number, dpr: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: dpr,
    mobile: false,
  });
}

/** Real mouse click on a native 480x270 coordinate. */
async function clickNative(page: Page, x: number, y: number): Promise<void> {
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.click(box.x + (x * box.width) / 480, box.y + (y * box.height) / 270);
}

async function openKitchen(page: Page): Promise<void> {
  await clickNative(page, 240, 133); // New game
  await ready(page, 'prepReady');
  await clickNative(page, 414, 253); // Open the shop!
  await ready(page, 'serviceReady');
}

/** Click a ticket near its left and right edges, so a small offset error is caught. */
async function expectTicketClick(page: Page, index: number, edge: -1 | 1): Promise<void> {
  const p = await page.evaluate(
    (i) => (window as unknown as HdWindow).__nyanService.ticketScreen(i),
    index,
  );
  const k = (await page.locator('canvas').boundingBox())!.width / 480;
  await page.mouse.click(p.x + edge * 29 * k, p.y);
  expect(
    await page.evaluate(() => (window as unknown as HdWindow).__nyanService.activeIdx()),
    `ticket ${index} selected`,
  ).toBe(index);
}

async function toppingLabelOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const names = new Set(['Chashu', 'Egg', 'Nori', 'Scallion', 'Menma', 'Corn']);
    const texts: { name: string; left: number; right: number; top: number; bottom: number }[] = [];
    const visit = (o: TextLike): void => {
      if (!o.visible) return;
      o.list?.forEach(visit);
      if (o.type !== 'Text' || !o.text || !names.has(o.text)) return;
      const w = o.width ?? 0;
      const h = o.height ?? 0;
      texts.push({
        name: o.text,
        left: (o.x ?? 0) - (o.originX ?? 0) * w,
        right: (o.x ?? 0) + (1 - (o.originX ?? 0)) * w,
        top: (o.y ?? 0) - (o.originY ?? 0) * h,
        bottom: (o.y ?? 0) + (1 - (o.originY ?? 0)) * h,
      });
    };
    for (const scene of (window as unknown as HdWindow).__nyan.scene.getScenes(true))
      scene.children.list.forEach(visit);
    const box = (o: (typeof texts)[number]) =>
      `${o.name} x ${o.left.toFixed(1)}-${o.right.toFixed(1)} y ${o.top.toFixed(1)}-${o.bottom.toFixed(1)}`;
    const hits: string[] = [];
    texts.forEach((a, i) =>
      texts.slice(i + 1).forEach((b) => {
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
          hits.push(`${box(a)} over ${box(b)}`);
      }),
    );
    return hits;
  });
}

/** No topping name may overlap another name on the kitchen pad or in the bowl. */
async function expectToppingLabelsSeparated(page: Page): Promise<void> {
  // The stage flag flips before the kitchen art finishes syncing: wait until the new labels
  // have settled, not just until the sim says it moved on.
  await expect.poll(() => toppingLabelOverlaps(page)).toEqual([]);
}

for (const screen of SCREENS) {
  test(`fills the screen, sharp and clickable: ${screen.label}`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const page = await openTitle(browser, baseURL!, screen);
    await expectGoodFit(page);
    if ('titleOnly' in screen) {
      // Software drawing manages a few frames a second at 4K: one real click is enough here.
      await clickNative(page, 240, 133);
      await ready(page, 'prepReady');
    } else {
      await openKitchen(page);
      await expectGoodFit(page);
      await expectTicketClick(page, 0, 1);
      await expectTicketClick(page, 1, -1);
      // The toppings stage has the most small labels. Assert the stage really was reached
      // before measuring, otherwise font checks can pass while still cooking the broth.
      await page.evaluate(() => {
        const kitchen = (window as unknown as HdWindow).__nyanService;
        for (let i = 0; i < 500 && kitchen.stage() === 'broth'; i++) kitchen.setBrothHeat(0.6);
        kitchen.stopNoodles();
      });
      await expect
        .poll(() => page.evaluate(() => (window as unknown as HdWindow).__nyanService.stage()))
        .toBe('toppings');
      await expectGoodFit(page);
      await expectToppingLabelsSeparated(page);
    }
    await page.context().close();
  });
}

test('the Full screen button enters and leaves full screen in the middle of service', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const page = await openTitle(browser, baseURL!, { width: 1440, height: 790, dpr: 2 });
  const isFull = () => page.evaluate(() => document.fullscreenElement !== null);
  const labels = () =>
    page.evaluate(() =>
      (window as unknown as HdWindow).__nyan.scene
        .getScenes(true)
        .flatMap((s) => s.children.list.flatMap((o) => (o.list ?? []).map((c) => c.text))),
    );
  // The title offers it, with a label.
  expect(await labels()).toContain('Full screen');
  await openKitchen(page);
  await expectTicketClick(page, 0, 1);

  await clickNative(page, 72, 233);
  await expect.poll(isFull).toBe(true);
  // Headless Chromium keeps the emulated window size, so apply the size a real screen reports.
  await moveTo(page, 1440, 900, 2);
  await expect.poll(async () => (await measure(page)).view.height).toBe(900);
  await expect.poll(labels).toContain('Exit full screen');
  await expectGoodFit(page);
  // Cooking continues where it was, and clicks still land.
  expect(await page.evaluate(() => (window as unknown as HdWindow).__nyanService.activeIdx())).toBe(
    0,
  );
  await expectTicketClick(page, 1, -1);

  await clickNative(page, 72, 233);
  await expect.poll(isFull).toBe(false);
  await moveTo(page, 1440, 790, 2);
  await expect.poll(labels).toContain('Full screen');
  await expectGoodFit(page);
  await expectTicketClick(page, 0, 1);

  // The F key does the same, and is a real way out.
  await page.keyboard.press('f');
  await expect.poll(isFull).toBe(true);
  await page.keyboard.press('f');
  await expect.poll(isFull).toBe(false);
  await page.context().close();
});

test('the adaptive path stays clickable without the sharp flag', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const page = await openTitle(browser, baseURL!, {
    width: 1440,
    height: 790,
    dpr: 2,
    adaptive: true,
  });
  await openKitchen(page);
  await expectTicketClick(page, 0, 1);
  await page.context().close();
});

test('moving between a standard and a Retina display redraws at the new sharpness', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const page = await openTitle(browser, baseURL!, { width: 1440, height: 790, dpr: 1 });
  await openKitchen(page);
  const before = (await measure(page)).backing;
  await moveTo(page, 1440, 790, 2);
  await expect.poll(async () => (await measure(page)).backing).toBeGreaterThan(before);
  await expectGoodFit(page);
  await expectTicketClick(page, 0, 1);
  await moveTo(page, 1920, 1080, 1);
  await expect.poll(async () => (await measure(page)).view.width).toBe(1920);
  await expect.poll(async () => (await measure(page)).backing).toBe(1920);
  await expectGoodFit(page);
  await expectTicketClick(page, 1, -1);
  await page.context().close();
});

test('a DPR change mid shop drag does not jump the camera', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const page = await openTitle(browser, baseURL!, { width: 1440, height: 790, dpr: 1 });
  await page.goto('/?scene=shop&seed=2026&speed=8&sharp=full');
  await page.waitForFunction(
    () => (window as unknown as Partial<HdWindow>).__nyan?.registry.get('shopReady') === true,
  );
  const backing = (await measure(page)).backing;
  const center = () =>
    page.evaluate(() => {
      const api = (
        window as unknown as {
          __nyanShop: { center(): { x: number; y: number } };
        }
      ).__nyanShop;
      return api.center();
    });
  const before = await center();
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await moveTo(page, 1440, 790, 2);
  await expect.poll(async () => (await measure(page)).dpr).toBe(2);
  // Without a new canvas size there is nothing stale to jump from.
  await expect.poll(async () => (await measure(page)).backing).toBeGreaterThan(backing);
  await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2);
  const after = await center();
  // A two-canvas-pixel move is one native pixel at 2x: no 30+ unit jump from stale coordinates.
  expect(Math.abs(after.x - before.x)).toBeLessThan(3);
  expect(Math.abs(after.y - before.y)).toBeLessThan(3);
  await page.mouse.up();
  await page.context().close();
});

test('a machine that draws too slowly gets fewer canvas pixels, not a smaller game', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 790 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  // Hold every frame back, like a browser without graphics acceleration.
  await page.addInitScript(() => {
    // Hide that this really is software drawing, which would start with fewer pixels anyway.
    const getExtension = WebGLRenderingContext.prototype.getExtension;
    WebGLRenderingContext.prototype.getExtension = function (this: WebGLRenderingContext, name) {
      return name === 'WEBGL_debug_renderer_info' ? null : getExtension.call(this, name);
    } as typeof getExtension;
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      window.setTimeout(() => real(cb), 90);
      return 0;
    };
  });
  await page.goto('/');
  await ready(page, 'titleReady');
  const { width, backing } = await measure(page);
  expect(backing).toBe(2880);
  await expect.poll(async () => (await measure(page)).backing, { timeout: 30_000 }).toBe(960);
  expect((await measure(page)).width).toBeCloseTo(width, 0);
  await clickNative(page, 240, 133);
  await ready(page, 'prepReady');
  await context.close();
});
