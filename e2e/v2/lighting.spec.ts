/** NN-A1.5: WorldLighting live proof (RT vs quad branch, ToD switch, no console errors). */
import { expect, test, type Browser, type TestInfo } from '@playwright/test';

const BASE = process.env.E2E_BASE_PATH ?? '/';

type Phase = 'morning' | 'midday' | 'dusk' | 'evening' | 'night';
type Target = { id: string; cssRect: { x: number; y: number; w: number; h: number } };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => { phase: string; tick: number };
    bridgeAdvance?: (ms: number) => void;
  };
  __nyanUi?: { snapshot: () => { targets: Target[] } };
  __nyanLighting?: {
    ready: () => boolean;
    phase: () => Phase;
    setTimeOfDay: (p: Phase) => void;
    glows: () => number;
    shadows: () => number;
    rt: () => 'rendertexture' | 'quad';
    rendererType: () => number;
    pixel: (x: number, y: number) => Promise<{ r: number; g: number; b: number } | null>;
  };
};

async function open(browser: Browser, testInfo: TestInfo, query: string) {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    hasTouch: false,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${BASE}${query}`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { context, page, errors };
}

test('default quality: ready at midday, picks RT on WebGL, switches to dusk', async ({
  browser,
}, testInfo) => {
  const { context, page, errors } = await open(browser, testInfo, '?v2=1&room=cart');
  try {
    const snap = await page.evaluate(() => {
      const l = (window as unknown as Hooks).__nyanLighting!;
      return {
        ready: l.ready(),
        phase: l.phase(),
        rt: l.rt(),
        renderer: l.rendererType(),
        glows: l.glows(),
        shadows: l.shadows(),
      };
    });
    expect(snap.ready).toBe(true);
    expect(snap.phase).toBe('midday');
    expect(snap.rt).toBe(snap.renderer === 2 ? 'rendertexture' : 'quad');
    expect(snap.glows).toBe(3);
    expect(snap.glows).toBeLessThanOrEqual(16);
    expect(snap.shadows).toBeLessThanOrEqual(2);
    await page.evaluate(() => (window as unknown as Hooks).__nyanLighting!.setTimeOfDay('dusk'));
    expect(await page.evaluate(() => (window as unknown as Hooks).__nyanLighting!.phase())).toBe(
      'dusk',
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('quality=low forces the flat quad fallback', async ({ browser }, testInfo) => {
  const { context, page, errors } = await open(browser, testInfo, '?v2=1&room=cart&quality=low');
  try {
    const snap = await page.evaluate(() => {
      const l = (window as unknown as Hooks).__nyanLighting!;
      return { ready: l.ready(), rt: l.rt() };
    });
    expect(snap.ready).toBe(true);
    expect(snap.rt).toBe('quad');
    await page.evaluate(() => (window as unknown as Hooks).__nyanLighting!.setTimeOfDay('night'));
    expect(await page.evaluate(() => (window as unknown as Hooks).__nyanLighting!.phase())).toBe(
      'night',
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

/** Live pixel proof: the RT multiply tints the room while erase punches spare light pools. */
test('rendertexture visibly tints the room at dusk but leaves lantern pools intact', async ({
  browser,
}, testInfo) => {
  // Static glow alpha (reducedMotion) keeps the sampled texels deterministic.
  const { context, page, errors } = await open(
    browser,
    testInfo,
    '?v2=1&room=cart&reducedMotion=1',
  );
  try {
    const renderer = await page.evaluate(() =>
      (window as unknown as Hooks).__nyanLighting!.rendererType(),
    );
    if (renderer !== 2) {
      expect(errors).toEqual([]);
      return;
    }
    const sample = async () =>
      page.evaluate(async () => {
        const l = (window as unknown as Hooks).__nyanLighting!;
        return {
          light: await l.pixel(56, 48),
          room: await l.pixel(200, 48),
        };
      });
    await page.waitForTimeout(150);
    const midday = await sample();
    expect(midday.light).not.toBeNull();
    expect(midday.room).not.toBeNull();
    await page.evaluate(() => (window as unknown as Hooks).__nyanLighting!.setTimeOfDay('dusk'));
    await page.waitForTimeout(150);
    const dusk = await sample();
    const delta = (
      a: { r: number; g: number; b: number },
      b: { r: number; g: number; b: number },
    ) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
    // The unpunched room texel changes with the multiply tint; the punched
    // lantern centre is preserved, proving the erase stamp lands on the light
    // (not 48px up-left from a stale frame display origin).
    expect(delta(midday.room!, dusk.room!)).toBeGreaterThan(3);
    expect(delta(midday.light!, dusk.light!)).toBeLessThan(3);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

/** Live wiring proof: seated cats get shadow decals from the bridge-driven pool. */
test('service cats produce shadow decals', async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const { context, page, errors } = await open(
    browser,
    testInfo,
    '?v2=1&room=cart&seed=42&pace=1.5x',
  );
  try {
    const tap = async (id: string) => {
      const rect = await page.evaluate((targetId) => {
        const h = window as unknown as Hooks;
        const t = h.__nyanUi!.snapshot().targets.find((v) => v.id === targetId);
        return t ? t.cssRect : null;
      }, id);
      if (rect) await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
      return !!rect;
    };
    const state = () => page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());
    for (const id of ['counter.primary', 'title.play']) if (await tap(id)) break;
    await page.waitForFunction(
      () =>
        ['morning', 'service'].includes(
          (window as unknown as Hooks).__nyanV2!.bridgeState!().phase,
        ),
      undefined,
      { timeout: 15_000 },
    );
    if ((await state()).phase === 'morning') await tap('morning.card.0');
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === 'service',
      undefined,
      { timeout: 15_000 },
    );
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanLighting!.shadows() > 0,
      undefined,
      { timeout: 30_000 },
    );
    const count = await page.evaluate(() => (window as unknown as Hooks).__nyanLighting!.shadows());
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
