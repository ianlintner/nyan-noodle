/** NN-A2.5: WeatherFx hook proof across all five ToD phases and five weather modes. */
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';

const BASE = process.env.E2E_BASE_PATH ?? '/';

type Phase = 'morning' | 'midday' | 'dusk' | 'evening' | 'night';
type Mode = 'clear' | 'rain' | 'petals' | 'leaves' | 'snow' | 'fireflies';
type Counts = { weather: number; ripples: number; lighting: number; total: number };
type Hooks = {
  __nyanV2?: { sceneStarts?: number };
  __nyanLighting?: {
    ready: () => boolean;
    phase: () => Phase;
    setTimeOfDay: (p: Phase) => void;
    rendererType: () => number;
  };
  __nyanWeather?: {
    mode: () => Mode;
    setWeather: (m: Mode) => void;
    activeParticles: () => number;
    counts: () => Counts;
    burstSample: () => void;
  };
};

const PHASES: Phase[] = ['morning', 'midday', 'dusk', 'evening', 'night'];
const MODES: Mode[] = ['rain', 'petals', 'leaves', 'snow', 'fireflies'];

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
  await page.waitForFunction(
    () => typeof (window as unknown as Hooks).__nyanWeather?.counts === 'function',
    undefined,
    { timeout: 20_000 },
  );
  return { context, page, errors };
}

const snapshot = (page: Page) =>
  page.evaluate(() => {
    const w = (window as unknown as Hooks).__nyanWeather!;
    return {
      mode: w.mode(),
      active: w.activeParticles(),
      counts: w.counts(),
      phase: (window as unknown as Hooks).__nyanLighting!.phase(),
    };
  });

test('all five ToD phases and five weather modes share one bounded emitter pool', async ({
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const { context, page, errors } = await open(browser, testInfo, '?v2=1&room=cart');
  try {
    expect((await snapshot(page)).mode).toBe('clear');
    for (const phase of PHASES) {
      await page.evaluate(
        (p) => (window as unknown as Hooks).__nyanLighting!.setTimeOfDay(p),
        phase,
      );
      expect((await snapshot(page)).phase).toBe(phase);
      for (const mode of MODES) {
        await page.evaluate((m) => (window as unknown as Hooks).__nyanWeather!.setWeather(m), mode);
        await page.waitForTimeout(80);
        const s = await snapshot(page);
        expect(s.mode, `${phase}/${mode}`).toBe(mode);
        expect(s.counts.total, `${phase}/${mode}`).toBeLessThanOrEqual(60);
        expect(s.counts.total).toBe(s.counts.weather + s.counts.ripples + s.counts.lighting);
        if (mode === 'fireflies') expect(s.counts.ripples).toBe(0);
      }
    }
    await page.evaluate(() => (window as unknown as Hooks).__nyanWeather!.setWeather('clear'));
    expect((await snapshot(page)).mode).toBe('clear');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('burstSample produces mixed emitters under the shared 60-particle cap', async ({
  browser,
}, testInfo) => {
  const { context, page, errors } = await open(browser, testInfo, '?v2=1&room=cart');
  try {
    await page.evaluate(() => {
      const l = (window as unknown as Hooks).__nyanLighting!;
      const w = (window as unknown as Hooks).__nyanWeather!;
      l.setTimeOfDay('night');
      w.setWeather('rain');
      w.burstSample();
    });
    await page.waitForTimeout(250);
    const { counts } = await snapshot(page);
    expect(counts.weather).toBeGreaterThan(0);
    expect(counts.lighting).toBeGreaterThan(0);
    expect(counts.total).toBeLessThanOrEqual(60);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('reducedMotion + low quality calms to <=12 particles with zero ripples, and writes the rain-night proof', async ({
  browser,
}, testInfo) => {
  const { context, page, errors } = await open(
    browser,
    testInfo,
    '?v2=1&room=cart&quality=low&reducedMotion=1',
  );
  try {
    await page.evaluate(() => {
      const l = (window as unknown as Hooks).__nyanLighting!;
      const w = (window as unknown as Hooks).__nyanWeather!;
      l.setTimeOfDay('night');
      w.setWeather('rain');
      w.burstSample();
    });
    await page.waitForTimeout(300);
    const { counts } = await snapshot(page);
    expect(counts.ripples).toBe(0);
    expect(counts.total).toBeLessThanOrEqual(12);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

/** Named visual proof: cozy lantern glows against a cool rainy night. */
test('writes test-results/v2-weather/desktop-1920--v2-rain-night.png', async ({
  browser,
}, testInfo) => {
  const { context, page, errors } = await open(browser, testInfo, '?v2=1&room=cart&seed=42');
  try {
    // Visual proof: the same night room must look different once rain and its
    // 50% cool tint are active, not merely report a different mode string.
    await page.evaluate(() => {
      const l = (window as unknown as Hooks).__nyanLighting!;
      const w = (window as unknown as Hooks).__nyanWeather!;
      l.setTimeOfDay('night');
      w.setWeather('clear');
    });
    await page.waitForTimeout(300);
    const clearNight = await page.screenshot({ scale: 'css' });
    await page.evaluate(() => (window as unknown as Hooks).__nyanWeather!.setWeather('rain'));
    await page.waitForTimeout(600);
    const rainNight = await page.screenshot({
      path: 'test-results/v2-weather/desktop-1920--v2-rain-night.png',
      scale: 'css',
    });
    expect(rainNight.equals(clearNight)).toBe(false);
    const counts = await page.evaluate(() => (window as unknown as Hooks).__nyanWeather!.counts());
    expect(counts.weather).toBeGreaterThan(0);
    expect(counts.total).toBeLessThanOrEqual(60);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
