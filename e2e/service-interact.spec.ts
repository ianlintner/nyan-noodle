import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { bypassCoach } from './coachBypass';

interface Interact {
  cats: { id: number; x: number; y: number; patience: number }[];
  pops: { id: number; x: number; y: number }[];
  collected: number[];
  greetsLeft: number;
}
interface W {
  __nyan?: {
    registry: { get(k: string): unknown };
    scene: { isPaused(key: string): boolean };
  };
  __nyanShop?: {
    interact(): Interact | null;
    plan(): { visits: { customerId: number; patienceBeats: number }[] };
    finishDay(): void;
    setSpeed(n: number): void;
    done(): boolean;
  };
  __nyanReport?: { report(): { tips: number; revenue: number } };
}

async function openShop(page: Page, speed: number): Promise<void> {
  await bypassCoach(page);
  await page.goto(`/?scene=shop&seed=2026&tier=cart&speed=${speed}`);
  await page.waitForFunction(
    () => (window as unknown as W).__nyan?.registry.get('shopReady') === true,
  );
}

const look = (page: Page): Promise<Interact> =>
  page.evaluate(() => (window as unknown as W).__nyanShop!.interact()!);

/** Play a service at speed; with `tap`, click every coin pop that shows up (real mouse). */
async function runDay(page: Page, tap: boolean): Promise<{ tips: number; taps: number }> {
  let taps = 0;
  for (let i = 0; i < 4000; i++) {
    const done = await page.evaluate(() => (window as unknown as W).__nyanShop!.done());
    if (done) break;
    if (tap) {
      const { pops } = await look(page);
      for (const pop of pops) {
        await page.mouse.click(pop.x, pop.y);
        taps += 1;
      }
    }
    await page.waitForTimeout(40);
  }
  await page.evaluate(() => (window as unknown as W).__nyanShop!.finishDay());
  await page.waitForFunction(() => !!(window as unknown as W).__nyanReport?.report);
  const report = await page.evaluate(() => (window as unknown as W).__nyanReport!.report());
  return { tips: report.tips, taps };
}

test('clicking a waiting cat on the canvas greets it and raises its patience', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openShop(page, 1);
  await page.waitForFunction(() => {
    const i = (window as unknown as W).__nyanShop!.interact();
    return !!i && i.cats.length > 0;
  });
  const patienceOf = (id: number): Promise<number> =>
    page.evaluate(
      (cid) =>
        (window as unknown as W).__nyanShop!.plan().visits.find((v) => v.customerId === cid)!
          .patienceBeats,
      id,
    );
  const budget = (await look(page)).greetsLeft;
  // Cats keep moving up the queue and may leave between reads; retry on a fresh cat.
  let greeted: { id: number; start: number } | null = null;
  for (let attempt = 0; attempt < 6 && !greeted; attempt++) {
    const current = await look(page);
    const cat = current.cats[0];
    if (!cat) {
      await page.waitForTimeout(150);
      continue;
    }
    const start = await patienceOf(cat.id);
    const now = (await look(page)).cats.find((c) => c.id === cat.id);
    if (!now) continue;
    // debug() already returns page-space coordinates (worldScreenPoint).
    await page.mouse.click(now.x, now.y);
    if ((await look(page)).greetsLeft < budget) greeted = { id: cat.id, start };
    else await page.waitForTimeout(150);
  }
  expect(greeted).not.toBeNull();
  await expect.poll(() => patienceOf(greeted!.id)).toBeGreaterThan(greeted!.start);
  expect((await look(page)).greetsLeft).toBe(budget - 1);
  await page.screenshot({ path: 'docs/playable/service-greet.png' });
  expect(errors).toEqual([]);
});

test('collecting tip pops raises the day tips above a no-tap run of the same seed', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const run = async (tap: boolean): Promise<{ tips: number; taps: number }> => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await openShop(page, 4);
    const out = await runDay(page, tap);
    await page.close();
    return out;
  };
  const idle = await run(false);
  const active = await run(true);
  expect(active.taps).toBeGreaterThan(0);
  expect(active.tips).toBeGreaterThan(idle.tips);
});

test('clicks on the pause overlay do not greet the cat underneath', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openShop(page, 1);
  await page.waitForFunction(() => {
    const i = (window as unknown as W).__nyanShop!.interact();
    return !!i && i.cats.length > 0;
  });
  const before = await look(page);
  const budget = before.greetsLeft;
  await page.keyboard.press('Escape');
  // The overlay is an active scene above the paused shop; its backdrop swallows clicks.
  await page.mouse.click(before.cats[0]!.x, before.cats[0]!.y);
  await page.keyboard.press('Escape');
  expect((await look(page)).greetsLeft).toBe(budget);
});

/** Map a native 480x270 coordinate to the scaled canvas and click it with a real mouse. */
async function clickNative(page: Page, x: number, y: number): Promise<void> {
  const box = (await page.locator('canvas').boundingBox())!;
  const k = box.width / 480;
  await page.mouse.click(box.x + x * k, box.y + y * k);
}

const isPaused = (page: Page, key: string): Promise<boolean> =>
  page.evaluate((sceneKey) => (window as unknown as W).__nyan!.scene.isPaused(sceneKey), key);

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return errors;
}

async function openKitchen(page: Page): Promise<void> {
  await bypassCoach(page);
  await page.goto('/?scene=service&seed=2026');
  await page.waitForFunction(
    () => (window as unknown as W).__nyan?.registry.get('serviceReady') === true,
  );
}

test.describe('classic pause / resume (real keyboard and mouse)', () => {
  test.use({ viewport: { width: 960, height: 540 } });

  test('Shop: ESC pauses, blocks greet clicks, ESC resumes; Resume button resumes again', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await openShop(page, 1);
    await page.waitForFunction(() => {
      const i = (window as unknown as W).__nyanShop!.interact();
      return !!i && i.cats.length > 0;
    });
    const budget = (await look(page)).greetsLeft;

    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ShopScene')).toBe(true);
    const cat = (await look(page)).cats[0]!;
    await page.mouse.click(cat.x, cat.y);
    expect((await look(page)).greetsLeft).toBe(budget);

    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ShopScene')).toBe(false);
    // The game clock advances again after resume.
    const before = await look(page);
    await expect
      .poll(async () => (await look(page)).cats.some((c) => c.x !== before.cats[0]!.x))
      .toBe(true);

    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ShopScene')).toBe(true);
    await clickNative(page, 240, 204); // Resume button center
    await expect.poll(() => isPaused(page, 'ShopScene')).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Shop: Mute toggle inside the pause overlay updates the audio snapshot', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await openShop(page, 1);
    const muted = () =>
      page.evaluate(
        () =>
          (
            window as unknown as W & {
              __nyanAudio: { snapshot(): { settings: { muted: boolean } } };
            }
          ).__nyanAudio!.snapshot().settings.muted,
      );
    const wasMuted = await muted();
    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ShopScene')).toBe(true);
    await clickNative(page, 240, 165); // Mute row center in the pause settings panel
    await expect.poll(muted).toBe(!wasMuted);
    expect(await isPaused(page, 'ShopScene')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ShopScene')).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Kitchen: ESC pauses/resumes, then the Resume button resumes again', async ({ page }) => {
    const errors = watchErrors(page);
    await openKitchen(page);
    await page.evaluate(() =>
      (
        window as unknown as W & { __nyanService: { select(i: number): void } }
      ).__nyanService!.select(0),
    );

    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ServiceScene')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ServiceScene')).toBe(false);

    await page.keyboard.press('Escape');
    await expect.poll(() => isPaused(page, 'ServiceScene')).toBe(true);
    await clickNative(page, 240, 204); // Resume button center
    await expect.poll(() => isPaused(page, 'ServiceScene')).toBe(false);
    expect(errors).toEqual([]);
  });
});

test('Kitchen: bowl art, topping labels and hints follow the active order', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchErrors(page);
  await openKitchen(page);
  await page.evaluate(() =>
    (
      window as unknown as W & {
        __nyanService: {
          select(i: number): void;
          setBrothHeat(h: number): void;
          stopNoodles(): void;
          stageArt(): {
            hint: { text: string };
            bowlFrame: string;
            toppingLabels: readonly string[];
            popCount: number;
          };
          required(): readonly string[];
        };
      }
    ).__nyanService!.select(0),
  );
  const art = () =>
    page.evaluate(() =>
      (
        window as unknown as W & {
          __nyanService: {
            stageArt(): {
              hint: { text: string };
              bowlFrame: string;
              toppingLabels: readonly string[];
              popCount: number;
            };
          };
        }
      ).__nyanService!.stageArt(),
    );
  const required = await page.evaluate(() =>
    (
      window as unknown as W & { __nyanService: { required(): readonly string[] } }
    ).__nyanService!.required(),
  );
  expect(required.length).toBeGreaterThan(0);
  expect((await art()).hint.text).toContain(`1-${required.length} toppings`);
  await page.evaluate(() => {
    const s = (window as unknown as W & { __nyanService: { setBrothHeat(h: number): void } })
      .__nyanService!;
    for (let i = 0; i < 60; i++) s.setBrothHeat(0.6);
  });
  await page.evaluate(() =>
    (
      window as unknown as W & { __nyanService: { stopNoodles(): void } }
    ).__nyanService!.stopNoodles(),
  );
  const assembly = await art();
  expect(assembly.bowlFrame).toMatch(/^food\/bowl_(shoyu|miso|tonkotsu|spicy|empty)$/);
  expect(assembly.toppingLabels.length).toBe(required.length);
  for (const label of assembly.toppingLabels) expect(label).toMatch(/^[A-Z][a-z]+$/);
  for (let i = 0; i < required.length; i++) {
    await page.evaluate(
      (n) =>
        (
          window as unknown as W & {
            __nyanService: { addToppingByIndex(i: number): void };
          }
        ).__nyanService!.addToppingByIndex(n),
      i,
    );
  }
  await page.evaluate(() =>
    (window as unknown as W & { __nyanService: { serve(): void } }).__nyanService!.serve(),
  );
  expect((await art()).popCount).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Kitchen: portrait hints are touch-first and follow the active order', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = watchErrors(page);
  await openKitchen(page);
  type Art = {
    portrait: boolean;
    stageArt: () => { hint: { text: string }; bowlFrame: string; toppingLabels: string[] };
    required: () => string[];
  };
  const portrait = () =>
    page.evaluate(
      () =>
        (
          window as unknown as { __nyanService: { layout(): { portrait: boolean } } }
        ).__nyanService!.layout().portrait,
    );
  expect(await portrait()).toBe(true);
  await page.evaluate(() =>
    (window as unknown as { __nyanService: { select(i: number): void } }).__nyanService!.select(0),
  );
  const required = await page.evaluate(() =>
    (window as unknown as { __nyanService: Art }).__nyanService!.required(),
  );
  const hint = await page.evaluate(
    () => (window as unknown as { __nyanService: Art }).__nyanService!.stageArt().hint.text,
  );
  expect(hint).toContain(`1-${required.length} toppings`);
  // The words printed on the on-screen buttons, not the (untappable) pot and basket art.
  expect(hint).toContain('HOLD');
  expect(hint).toContain('STOP');
  expect(hint).toContain('SERVE');
  expect(hint).not.toContain('SPACE');
  expect(errors).toEqual([]);
});
