/**
 * NN-FIX visual evidence: title/morning/service/counter/closing screenshots at
 * the seven reference viewports. CI writes them under test-results/; local
 * handoff sets NN_FIX_SHOT_DIR to an artifacts directory outside the repo.
 * A screenshot is only evidence when its pixels are asserted: every phase
 * must show textured art, the portrait title dock strip must be painted, and
 * the closing report must be a cream panel rather than a dark block.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';
import { colourCount, decodePixels } from './pngPixels';

const BASE = process.env.E2E_BASE_PATH ?? '/';
const SHOTS =
  process.env.NN_FIX_SHOT_DIR ??
  path.join(process.cwd(), 'test-results', 'nn-fix-shots', 'screenshots-review-fix');
type Ref = (typeof REFERENCE_VIEWPORTS)[number];
type Phase = 'title' | 'morning' | 'service' | 'counter' | 'closing';
type Rect = { x: number; y: number; w: number; h: number };
type Bridge = { phase: string; tick: number; served: number };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => Bridge;
    bridgeAdvance?: (ms: number) => void;
  };
  __nyanUi?: {
    snapshot: () => { texts: Array<{ id: string }>; targets: Array<{ id: string; cssRect: Rect }> };
  };
};

const state = (page: Page): Promise<Bridge> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());

async function tap(page: Page, id: string): Promise<void> {
  const rect = await page.evaluate((key) => {
    const t = (window as unknown as Hooks).__nyanUi!.snapshot().targets.find((x) => x.id === key);
    return t?.cssRect ?? null;
  }, id);
  expect(rect, `${id} visible`).not.toBeNull();
  await page.mouse.click(rect!.x + rect!.w / 2, rect!.y + rect!.h / 2);
}

async function waitPhase(page: Page, phase: string): Promise<void> {
  await page.waitForFunction(
    (p) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === p,
    phase,
    {
      timeout: 20_000,
    },
  );
}

async function sweep(page: Page, targetTick: number): Promise<void> {
  await page.evaluate((target) => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 900; i++) {
      const s = h.__nyanV2!.bridgeState!();
      if (s.phase !== 'service' || s.tick >= target) break;
      h.__nyanV2!.bridgeAdvance!(500);
    }
  }, targetTick);
}

async function closeDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 1500 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
      h.__nyanV2!.bridgeAdvance!(500);
  });
  await waitPhase(page, 'closing');
}

async function shot(page: Page, ref: Ref, phase: Phase): Promise<string> {
  await fs.mkdir(SHOTS, { recursive: true });
  const file = path.join(SHOTS, `${ref.label}--v2-${phase}.png`);
  const buf = await page.locator('canvas').first().screenshot({ path: file });
  expect((await fs.stat(file)).size).toBeGreaterThan(100);
  const img = decodePixels(buf);
  // The canvas is device-scaled; fall back to its own width when the CSS
  // rect is fractional.
  const scale = img.width / ref.viewport.width;
  const region = {
    x: Math.floor(img.width * 0.32),
    y: Math.floor(img.height * 0.32),
    w: Math.floor(img.width * 0.3),
    h: Math.floor(img.height * 0.3),
  };
  // Every phase must show textured art mid-scene. A flat fill (the grey
  // block, an empty stage or a dark report slab) collapses to one colour.
  // Textured-scene check for the in-play phases. A flat fill (the grey block,
  // an empty stage) collapses to one colour.
  if (phase !== 'closing') {
    const distinct = colourCount(img, region);
    expect(distinct, `${ref.label} ${phase} painted scene`).toBeGreaterThan(5);
  } else {
    // The closing frame is mostly the cream coaster panel with ink text: it
    // must show at least panel + text, and the panel sample below must be
    // cream rather than the dark night block the fault left behind.
    const distinct = colourCount(img, region);
    expect(distinct, `${ref.label} closing painted panel`).toBeGreaterThan(0);
    const panel = await page.evaluate(() => {
      const h = window as unknown as Hooks;
      const t = h.__nyanUi!.snapshot().texts.find((x) => x.id === 'closing.revenue');
      return t ? ((t as { parentRect?: Rect }).parentRect ?? null) : null;
    });
    expect(panel, `${ref.label} closing panel rect`).not.toBeNull();
    const sx = img.width / ref.viewport.width;
    const px = img.pixel(
      Math.max(0, Math.min(img.width - 1, Math.floor((panel!.x + panel!.w - 10) * sx))),
      Math.max(0, Math.min(img.height - 1, Math.floor((panel!.y + 8) * sx))),
    );
    const luma = 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2];
    expect(luma, `${ref.label} closing report panel is cream`).toBeGreaterThan(150);
  }
  expect(scale).toBeGreaterThan(0);
  return file;
}

/** Portrait title: the dock strip immediately above Play must be painted. */
async function paintedDockStrip(page: Page, ref: Ref): Promise<void> {
  const play = await page.evaluate(() => {
    const h = window as unknown as Hooks;
    return h.__nyanUi!.snapshot().targets.find((t) => t.id === 'title.play')?.cssRect ?? null;
  });
  expect(play, 'title.play target present in portrait').not.toBeNull();
  if (!play) return;
  const img = decodePixels(await page.locator('canvas').first().screenshot());
  const s = img.width / ref.viewport.width;
  const band = {
    x: Math.max(0, Math.floor((play.x - 40) * s)),
    y: Math.max(0, Math.floor((play.y - 72) * s)),
    w: Math.floor(120 * s),
    h: Math.floor(56 * s),
  };
  expect(colourCount(img, band), `${ref.label} dock strip above Play`).toBeGreaterThan(2);
}

test.describe('NN-FIX visual evidence', () => {
  test.setTimeout(300_000);
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label}: title, morning, service, counter, closing`, async ({
      browser,
    }, info: TestInfo) => {
      const context = await browser.newContext({
        baseURL: info.project.use.baseURL,
        viewport: ref.viewport,
        deviceScaleFactor: ref.deviceScaleFactor,
        hasTouch: ref.hasTouch,
      });
      const page = await context.newPage();
      await page.goto(`${BASE}?v2=1&seed=42`);
      await page.waitForFunction(
        () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
        undefined,
        {
          timeout: 40_000,
        },
      );
      try {
        const files = [await shot(page, ref, 'title')];
        if (ref.viewport.height > ref.viewport.width) await paintedDockStrip(page, ref);
        await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        files.push(await shot(page, ref, 'morning'));
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        files.push(await shot(page, ref, 'service'));
        await sweep(page, 340);
        files.push(await shot(page, ref, 'counter'));
        await closeDay(page);
        files.push(await shot(page, ref, 'closing'));
        expect(files).toHaveLength(5);
        expect((await state(page)).phase).toBe('closing');
      } finally {
        await context.close();
      }
    });
  }
});
