/** NN-A1.5: WorldLighting live proof (RT vs quad branch, ToD switch, no console errors). */
import { expect, test, type Browser, type TestInfo } from '@playwright/test';

const BASE = process.env.E2E_BASE_PATH ?? '/';

type Phase = 'morning' | 'midday' | 'dusk' | 'evening' | 'night';
type Hooks = {
  __nyanV2?: { sceneStarts?: number };
  __nyanLighting?: {
    ready: () => boolean;
    phase: () => Phase;
    setTimeOfDay: (p: Phase) => void;
    glows: () => number;
    shadows: () => number;
    rt: () => 'rendertexture' | 'quad';
    rendererType: () => number;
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
