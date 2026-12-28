/** NN-G3.6 Gate 1 pack: 35 PNGs, lints per phase, short clip, FUN-1..3 evidence.
 * Pre-day state is exported at title before startDay(); choice from shown card. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { live } from '@nyan-noodle/sim';
import { REFERENCE_VIEWPORTS } from './viewports';
const BASE = process.env.E2E_BASE_PATH ?? '/';
const SHOTS = path.resolve('docs/gates/gate1/screenshots');
const CLIP = path.resolve('docs/gates/gate1/gate1-clip.webm');
const EVIDENCE = path.resolve('test-results/gate1-pack');
const PHASES = ['title', 'morning', 'service', 'counter', 'closing'] as const;
type Phase = (typeof PHASES)[number];
type Ref = (typeof REFERENCE_VIEWPORTS)[number];
type Rect = { x: number; y: number; w: number; h: number };
type Target = { id: string; zone: string; uiW: number; uiH: number; words: number; cssRect: Rect };
type Snapshot = {
  coverage: number;
  cssW: number;
  cssH: number;
  safe: { top: number; right: number; bottom: number; left: number };
  targets: Target[];
  copy: Array<{ id: string; words: number }>;
  texts: Array<{ id: string; text: string; capHeightCss: number }>;
};
type BridgeState = {
  phase: string;
  tick: number;
  served: number;
  waitingCats: number;
  manualServe: boolean;
  sceneFlags: { seed: number };
};
type Stamped = { tick: number; cmd: Record<string, unknown> };
type Hooks = {
  __nyanV2?: {
    sceneStarts?: number;
    bridgeState?: () => BridgeState;
    bridgeCommands?: () => Stamped[];
    bridgeAdvance?: (deltaMs: number) => void;
  };
  __nyanUi?: { snapshot: () => Snapshot };
};
type SaveFile = {
  format: string;
  manualServe: boolean;
  pace: '1x' | '1.5x';
  state: Record<string, unknown>;
};
type Choice = Parameters<typeof live.measureLiveDay>[1];
const snap = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanUi!.snapshot!());
const state = (page: Page): Promise<BridgeState> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeState!());
const commands = (page: Page): Promise<Stamped[]> =>
  page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeCommands!());
async function open(
  browser: Browser,
  info: TestInfo,
  ref: Ref,
  videoDir?: string,
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: ref.viewport,
    deviceScaleFactor: ref.deviceScaleFactor,
    hasTouch: ref.hasTouch,
    ...(videoDir ? { recordVideo: { dir: videoDir, size: ref.viewport } } : {}),
  });
  const page = await context.newPage();
  const dialogs: string[] = [];
  page.on('dialog', (d) => (dialogs.push(d.message()), void d.dismiss()));
  (page as Page & { __dialogs?: string[] }).__dialogs = dialogs;
  await page.goto(`${BASE}?v2=1&seed=42`);
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2?.sceneStarts === 1,
    undefined,
    { timeout: 40_000 },
  );
  return { page, context };
}
async function expectUxLints(page: Page, ref: Ref, phase: Phase): Promise<void> {
  const { s, canvas, vv } = await page.evaluate(() => {
    const c = document.querySelector('canvas')!.getBoundingClientRect();
    return {
      s: (window as unknown as Hooks).__nyanUi!.snapshot!(),
      canvas: { x: c.left, y: c.top, w: c.width, h: c.height },
      vv: { w: visualViewport?.width ?? innerWidth, h: visualViewport?.height ?? innerHeight },
    };
  });
  const label = (what: string): string => `${ref.label} ${phase} ${what}`;
  expect(s.coverage, label('U1')).toBeGreaterThanOrEqual(0.995);
  expect(s.coverage).toBeCloseTo((canvas.w * canvas.h) / (vv.w * vv.h), 3);
  expect([s.cssW, s.cssH]).toEqual([canvas.w, canvas.h]);
  const edges = [canvas.x, canvas.y, vv.w - canvas.x - canvas.w, vv.h - canvas.y - canvas.h];
  for (const edge of edges) expect(Math.abs(edge), label('U1 edge')).toBeLessThanOrEqual(1);
  expect(s.targets.length, label('U3 targets')).toBeGreaterThan(0);
  const overlap = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const gap = (a: Rect, b: Rect): number =>
    Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h);
  for (const t of s.targets) {
    const r = t.cssRect;
    expect(t.words, label(`${t.id} words`)).toBeLessThanOrEqual(3);
    expect([r.x, r.y].every(Number.isFinite), label(`${t.id} finite`)).toBe(true);
    const min = t.zone === 'counter' ? 32 : 30;
    for (const [what, value, lo, hi] of [
      ['w', r.w, 0, s.cssW - r.x],
      ['h', r.h, 0, s.cssH - r.y],
      ['x', r.x, s.safe.left, s.cssW - s.safe.right - r.w],
      ['y', r.y, s.safe.top, s.cssH - s.safe.bottom - r.h],
      ['uiW', t.uiW, min, Infinity],
      ['uiH', t.uiH, min, Infinity],
      ['cssW', r.w, 45, Infinity],
      ['cssH', r.h, 45, Infinity],
    ] as Array<[string, number, number, number]>) {
      if (!ref.hasTouch && ['uiW', 'uiH', 'cssW', 'cssH'].includes(what)) continue;
      if (hi === Infinity) expect(value, label(`${t.id} ${what}`)).toBeGreaterThanOrEqual(lo);
      else {
        expect(value, label(`${t.id} ${what} >=`)).toBeGreaterThanOrEqual(lo - 0.001);
        expect(value, label(`${t.id} ${what} <=`)).toBeLessThanOrEqual(hi + 0.001);
      }
    }
  }
  for (let i = 0; i < s.targets.length; i++)
    for (let j = i + 1; j < s.targets.length; j++) {
      const a = s.targets[i]!;
      const b = s.targets[j]!;
      // CoasterModal's frozen world.spec alias shares the nextDay hit box in closing.
      const alias =
        phase === 'closing' &&
        [a.id, b.id].includes('counter.primary') &&
        [a.id, b.id].includes('closing.nextDay');
      if (alias) continue;
      expect(overlap(a.cssRect, b.cssRect), label(`${a.id}/${b.id} overlap`)).toBe(false);
      expect(gap(a.cssRect, b.cssRect), label(`${a.id}/${b.id} gap`)).toBeGreaterThanOrEqual(8);
    }
  expect(s.targets.length, label('U5 count')).toBeLessThanOrEqual(12);
  for (const c of s.copy) expect(c.words, label(`${c.id} words`)).toBeLessThanOrEqual(12);
  expect(s.texts.length, label('U10 texts')).toBeGreaterThanOrEqual(1);
  const floor = ref.label.startsWith('phone') ? 10.65 : ref.label.startsWith('tablet') ? 13 : 14;
  for (const t of s.texts) {
    expect(t.text, label(`${t.id} touch purity`)).not.toMatch(
      /\b(SPACE|ESC|ENTER|CLICK|SHIFT|CTRL|KEYS?)\b/i,
    );
    expect(t.capHeightCss, label(`U4 ${t.id}`)).toBeGreaterThanOrEqual(floor);
  }
}
const tap = async (page: Page, id: string): Promise<void> => {
  const t = (await snap(page)).targets.find((x) => x.id === id);
  expect(t, `${id} visible`).toBeDefined();
  await page.mouse.click(t!.cssRect.x + t!.cssRect.w / 2, t!.cssRect.y + t!.cssRect.h / 2);
};
const waitPhase = (page: Page, phase: string): Promise<unknown> =>
  page.waitForFunction(
    (p) => (window as unknown as Hooks).__nyanV2!.bridgeState!().phase === p,
    phase,
    { timeout: 20_000 },
  );
async function sweepTo(page: Page, targetTick: number): Promise<void> {
  const swept = await page.evaluate((target) => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 900; i++) {
      const s = h.__nyanV2!.bridgeState!();
      if (s.phase !== 'service' || s.tick >= target) break;
      h.__nyanV2!.bridgeAdvance!(500);
    }
    return h.__nyanV2!.bridgeState!().tick;
  }, targetTick);
  expect(swept).toBeGreaterThanOrEqual(targetTick);
}
async function closeDay(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = window as unknown as Hooks;
    for (let i = 0; i < 1500 && h.__nyanV2!.bridgeState!().phase === 'service'; i++)
      h.__nyanV2!.bridgeAdvance!(500);
  });
  await waitPhase(page, 'closing');
}
async function gesture(
  page: Page,
  cdp: CDPSession,
  ref: Ref,
  id: string,
  holdMs = 0,
): Promise<boolean> {
  const r = (await snap(page)).targets.find((t) => t.id === id)?.cssRect;
  if (!r) return false;
  const x = Math.round(r.x + r.w / 2);
  const y = Math.round(r.y + r.h / 2);
  if (!ref.hasTouch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    if (holdMs) await page.waitForTimeout(holdMs);
    await page.mouse.up();
    return true;
  }
  const point = [{ x, y, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
}
const flush = (page: Page, n = 12): Promise<number> =>
  page.evaluate((count) => {
    for (let i = 0; i < count; i++) (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(100);
    return count;
  }, n);
async function cookBowl(page: Page, cdp: CDPSession, ref: Ref, requireServe = true): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as Hooks).__nyanV2!.bridgeState!().waitingCats > 0,
    undefined,
    { timeout: 30_000 },
  );
  if (!(await gesture(page, cdp, ref, 'counter.pot', 580))) return;
  await gesture(page, cdp, ref, 'counter.basket');
  const toppings = (await snap(page)).targets
    .filter((t) => t.id.startsWith('counter.top.'))
    .map((t) => t.id);
  for (const id of toppings) await gesture(page, cdp, ref, id);
  await flush(page);
  if (requireServe)
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().served > 0,
      undefined,
      { timeout: 15_000 },
    );
}
async function playNight(page: Page, cdp: CDPSession, ref: Ref): Promise<void> {
  for (let round = 0; round < 14; round++) {
    await sweepTo(page, Math.min(1000, 340 + round * 50));
    const s = await state(page);
    if (s.phase === 'service' && s.waitingCats > 0) await cookBowl(page, cdp, ref, false);
  }
}
async function shot(page: Page, ref: Ref, phase: Phase): Promise<void> {
  await fs.mkdir(SHOTS, { recursive: true });
  await page
    .locator('canvas')
    .first()
    .screenshot({
      path: path.join(SHOTS, `${ref.label}--v2-${phase}.png`),
    });
}
async function exportSave(page: Page): Promise<SaveFile> {
  await tap(page, 'hud.gear');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as Hooks)
            .__nyanUi!.snapshot()!
            .targets.filter((t) => t.id.startsWith('settings.')).length,
      ),
    )
    .toBeGreaterThanOrEqual(10);
  await tap(page, 'settings.save');
  const area = page.locator('textarea');
  await expect(area).toBeVisible();
  const json = await area.inputValue();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(area).toHaveCount(0);
  // The DOM overlay's Close may also dismiss the sheet on small viewports;
  // unpause only when its tap target is still visible.
  const t = (await snap(page)).targets.find((x) => x.id === 'settings.close');
  if (t) await page.mouse.click(t.cssRect.x + t.cssRect.w / 2, t.cssRect.y + t.cssRect.h / 2);
  const save = JSON.parse(json) as SaveFile;
  expect(save.format).toBe('nyan-noodle-save-v2');
  return save;
}
async function shownChoice(page: Page, save: SaveFile): Promise<Choice> {
  const titles: Record<string, Choice['specialId']> = {
    Chashu: 'extra-chashu',
    'Cozy broth': 'cozy-broth',
    Regulars: 'regulars-night',
  };
  const id = await page.evaluate(
    () =>
      (window as unknown as Hooks)
        .__nyanUi!.snapshot()!
        .texts.find((x) => x.id === 'morning.card.0.tag')?.text ?? '',
  );
  const specialId = titles[id];
  expect(specialId, `card 0 tag ${id} maps to a special`).toBeDefined();
  const s = save.state as { seed: number; clock: { day: number } };
  expect(specialId).toBe(live.dealMorningSpecials(s.seed, s.clock.day)[0]);
  // MorningTray hard-codes clear weather for all three cards.
  return { specialId: specialId!, weather: 'clear' };
}
async function playPack(
  browser: Browser,
  info: TestInfo,
  ref: Ref,
  videoDir?: string,
): Promise<{ log: Stamped[]; save: SaveFile; choice: Choice }> {
  const { page, context } = await open(browser, info, ref, videoDir);
  const cdp = await context.newCDPSession(page);
  try {
    // Export at title: this is the exact SimState startDay() uses as preDayState.
    await expectUxLints(page, ref, 'title');
    await shot(page, ref, 'title');
    const save = await exportSave(page);
    expect([save.manualServe, (await state(page)).manualServe]).toEqual([false, false]);
    await tap(page, 'title.play');
    await waitPhase(page, 'morning');
    const morningTargets = async () =>
      (await snap(page)).targets.filter((t) => t.id.startsWith('morning.card.')).length;
    await expect.poll(morningTargets).toBe(3);
    const choice = await shownChoice(page, save);
    await expectUxLints(page, ref, 'morning');
    await shot(page, ref, 'morning');
    await tap(page, 'morning.card.0');
    await waitPhase(page, 'service');
    await page.waitForFunction(
      () => (window as unknown as Hooks).__nyanV2!.bridgeState!().tick >= 12,
      undefined,
      { timeout: 30_000 },
    );
    await expectUxLints(page, ref, 'service');
    await shot(page, ref, 'service');
    // A counter verb: hold the pot, then stop it with the basket. Screenshots
    // are taken with the counter controls visible and a real gesture recorded.
    await cookBowl(page, cdp, ref);
    await sweepTo(page, 340);
    await expectUxLints(page, ref, 'counter');
    await shot(page, ref, 'counter');
    await playNight(page, cdp, ref);
    const log = await commands(page);
    expect(log.some((entry) => (entry.cmd as { t?: string }).t === 'ladle')).toBe(true);
    await sweepTo(page, 1000);
    await closeDay(page);
    await expectUxLints(page, ref, 'closing');
    await shot(page, ref, 'closing');
    expect((page as Page & { __dialogs?: string[] }).__dialogs).toEqual([]);
    return { log, save, choice };
  } finally {
    await context.close();
  }
}
test.describe('NN-G3.6 Gate 1 owner playtest pack', () => {
  test.setTimeout(300_000);
  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label} captures all five Gate 1 phases with UX lints`, async ({
      browser,
    }, info) => {
      await playPack(browser, info, ref);
      for (const phase of PHASES) {
        const file = path.join(SHOTS, `${ref.label}--v2-${phase}.png`);
        const bytes = await fs.stat(file);
        expect(bytes.size, `${file} is a non-empty screenshot`).toBeGreaterThan(100);
      }
    });
  }
  test('captures a short phone service clip', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, info, ref, EVIDENCE);
    const video = page.video()!;
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      await cookBowl(page, await context.newCDPSession(page), ref);
    } finally {
      await context.close();
      await video.saveAs(CLIP);
    }
  });
  test('records live FUN-1..3 numbers inside the stylebook targets', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { log, save, choice } = await playPack(browser, info, ref);
    // The export was captured at title: it is the bridge's real preDayState,
    // and choice came from the card the browser actually showed and tapped.
    expect(save.manualServe).toBe(false);
    const metrics = live.measureLiveDay(
      save.state as unknown as Parameters<typeof live.measureLiveDay>[0],
      choice,
      log as unknown as Parameters<typeof live.measureLiveDay>[2],
    );
    // STYLEBOOK.md §10 FUN-1..3 (Cart); ticks are 100 ms each.
    expect(metrics.apm, 'FUN-1 APM 12..24').toBeGreaterThanOrEqual(12);
    expect(metrics.apm, 'FUN-1 APM 12..24').toBeLessThanOrEqual(24);
    expect(metrics.maxDeadAirTicks, 'FUN-2 <= 6.0 s').toBeLessThanOrEqual(60);
    expect(metrics.timeToFirstRewardTicks, 'FUN-3 <= 35 s').toBeLessThanOrEqual(350);
    await fs.mkdir(EVIDENCE, { recursive: true });
    await fs.writeFile(
      path.join(EVIDENCE, 'gate1-metrics.json'),
      `${JSON.stringify({ choice, manualServe: save.manualServe, ...metrics }, null, 2)}\n`,
    );
  });
});
