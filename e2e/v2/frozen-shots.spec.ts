/**
 * NN-FIX visual evidence: title/morning/service/counter/closing screenshots at
 * the seven reference viewports, saved outside the repo for handoff review.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';

const BASE = process.env.E2E_BASE_PATH ?? '/';
const SHOTS = process.env.NN_FIX_SHOT_DIR ?? path.resolve('test-results/nn-fix-shots');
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
    snapshot: () => { targets: Array<{ id: string; cssRect: Rect }> };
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
  await page.locator('canvas').first().screenshot({ path: file });
  expect((await fs.stat(file)).size).toBeGreaterThan(100);
  return file;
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
