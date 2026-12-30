import { expect, test, type Page } from './browserTest';

const SHOT_DIR = 'docs/playable';

async function clickNative(page: Page, x: number, y: number, nativeWidth = 480): Promise<void> {
  const box = (await page.locator('canvas').boundingBox())!;
  const k = box.width / nativeWidth;
  await page.mouse.click(box.x + x * k, box.y + y * k);
}

const ready = (page: Page, key: string) =>
  page.waitForFunction(
    (k) =>
      (
        window as unknown as { __nyan: { registry: { get(k: string): unknown } } }
      ).__nyan.registry.get(k) === true,
    key,
  );

type BrokeSnapshot = {
  stock: number;
  coins: number;
  pantryDay: number;
  day: number;
  offer: boolean;
};

const snapshot = (page: Page): Promise<BrokeSnapshot> =>
  page.evaluate(`(() => {
    const s = window.__nyanPrep.state();
    return {
      stock: s.stock,
      coins: s.economy.fishCoins,
      pantryDay: s.pantryDay,
      day: s.clock.day,
      offer: window.__nyanPrep.offer(),
    };
  })()`) as Promise<BrokeSnapshot>;

test('a broke, empty pantry can still open the shop with the neighbour lifeline', async ({
  page,
}) => {
  await page.goto('/');
  await ready(page, 'titleReady');
  await page.waitForTimeout(500);
  // Real click on "New game" (menu panel: content x=168..300, 2nd button).
  await clickNative(page, 240, 133);
  await ready(page, 'prepReady');
  await page.evaluate('window.__nyanPrep.forceBroke()');

  expect(await snapshot(page)).toMatchObject({ stock: 0, coins: 0, offer: true });

  // The old dead-end message must not let the player through.
  await clickNative(page, 414, 253);
  expect(await page.evaluate('window.__nyan.registry.get("serviceReady") === true')).toBe(false);

  await page.screenshot({ path: `${SHOT_DIR}/pantry-offer.png` });

  // The pantry button face is native (330,125), 140x32; click its real centre.
  await clickNative(page, 400, 141);
  const after = await snapshot(page);
  expect(after).toMatchObject({ stock: 5, coins: 0, pantryDay: after.day, offer: false });
  await page.screenshot({ path: `${SHOT_DIR}/pantry-taken.png` });

  await clickNative(page, 414, 253);
  await ready(page, 'serviceReady');
  expect(await page.evaluate('window.__nyanService.inSession()')).toBe(true);
});

test('portrait pantry face is wholly visible and takes the offer once at 390x844', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await ready(page, 'titleReady');
  // Title still uses the 480 frame; Prep switches to 320x568.
  await page.waitForTimeout(500);
  await clickNative(page, 240, 133);
  try {
    await page.waitForFunction(
      () =>
        (
          window as unknown as { __nyan: { registry: { get(k: string): unknown } } }
        ).__nyan.registry.get('prepReady') === true,
      undefined,
      { timeout: 3000 },
    );
  } catch {
    await clickNative(page, 240, 133);
  }
  await ready(page, 'prepReady');
  await page.evaluate('window.__nyanPrep.forceBroke()');
  expect(await snapshot(page)).toMatchObject({ stock: 0, coins: 0, offer: true });
  // Wait until the canvas has actually refit to the 320x568 portrait frame.
  await page.waitForFunction(
    () => (document.querySelector('canvas')?.getBoundingClientRect().height ?? 0) > 400,
  );
  await page.waitForTimeout(800);
  // Portrait pantry face is native (16,356), 288x44 in the 320 frame.
  await clickNative(page, 160, 378, 320);
  await page.waitForFunction(() => {
    const s = (
      window as unknown as { __nyanPrep: { state(): { stock: number } } }
    ).__nyanPrep.state();
    return s.stock === 5;
  });
  const after = await snapshot(page);
  expect(after).toMatchObject({ stock: 5, coins: 0, pantryDay: after.day, offer: false });
  await clickNative(page, 160, 542, 320);
  try {
    await page.waitForFunction(
      () =>
        (
          window as unknown as { __nyan: { registry: { get(k: string): unknown } } }
        ).__nyan.registry.get('serviceReady') === true,
      undefined,
      { timeout: 3000 },
    );
  } catch {
    await page.waitForTimeout(500);
    await clickNative(page, 160, 542, 320);
    await ready(page, 'serviceReady');
  }
  expect(await page.evaluate('window.__nyanService.inSession()')).toBe(true);
});
