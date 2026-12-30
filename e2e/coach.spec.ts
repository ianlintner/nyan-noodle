import { expect, test, type Page, type TestInfo } from './browserTest';

/**
 * First-run coaching: a fresh settings slot shows one callout per scene, and every coached
 * screen exposes a "?" with keyboard/touch controls. Phaser text lives on the canvas, so the
 * assertions read the small read-only debug snapshot instead of DOM selectors.
 */
interface Snapshot {
  seen: string[];
  open: 'callout' | 'help' | null;
  id: string | null;
  text: string | null;
  calloutBounds: { id: string; x: number; y: number; w: number; h: number } | null;
}
interface W {
  __nyan?: {
    registry: { get(key: string): unknown };
    scene: { getScenes(activeOnly: boolean): PhaserScene[] };
  };
  __nyanTitle?: { newGame(): void; continueGame(): Promise<void> };
  __nyanPrep?: { openShop(): void; refresh(): void };
  __nyanService?: { openDoors(): void };
  __nyanShop?: { setSpeed(n: number): void };
  __nyanReport?: { upgrades(): void };
  __nyanSession?: { state: { lastReport?: { day: number } | null }; update(state: unknown): void };
  __nyanCoach?: { snapshot(): Snapshot; flush(): Promise<void>; reset(): Promise<void> };
  __nyanGoals?: { forceGrandOpening(): string };
}

/** Live Phaser display-list boxes read from the browser, not from a debug constant. */
interface PhaserScene {
  scene: { key: string };
  children: {
    list: {
      type: string;
      name: string;
      depth: number;
      text?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      list?: { text?: string }[];
      getBounds?(): { x: number; y: number; width: number; height: number };
    }[];
  };
}
interface UiBox {
  type: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

test.use({ viewport: { width: 1280, height: 720 } });

const flag = (page: Page, key: string) =>
  page.waitForFunction((k) => (window as unknown as W).__nyan?.registry.get(k) === true, key, {
    timeout: 40_000,
  });
const snapshot = (page: Page): Promise<Snapshot> =>
  page.evaluate(() => (window as unknown as W).__nyanCoach!.snapshot());

/** Native 480x270 coordinates -> real mouse click on the scaled canvas. */
async function clickNative(page: Page, x: number, y: number): Promise<void> {
  const box = (await page.locator('canvas').boundingBox())!;
  const k = box.width / 480;
  await page.mouse.click(box.x + x * k, box.y + y * k);
}

const shot = async (page: Page, info: TestInfo, name: string) => {
  if (info.project.name !== 'chromium') return;
  await page.waitForTimeout(150);
  await page.screenshot({ path: `docs/playable/${name}.png` });
};

test('a new save sees the Prep callout once and not after a reload', async ({ page }, info) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await flag(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await flag(page, 'prepReady');

  await expect.poll(() => snapshot(page)).toMatchObject({ open: 'callout', id: 'prep' });
  expect((await snapshot(page)).text).toContain('Open the shop');
  await shot(page, info, 'coach-prep');

  // Any tap away dismisses the callout without blocking the controls underneath.
  await clickNative(page, 240, 180);
  await expect.poll(() => snapshot(page)).toMatchObject({ open: null, id: null });
  await page.evaluate(() => (window as unknown as W).__nyanCoach!.flush());

  await page.reload();
  await flag(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.continueGame());
  await flag(page, 'prepReady');
  await page.waitForTimeout(250);
  const after = await snapshot(page);
  expect(after.seen).toContain('prep');
  expect(after.open).toBeNull();
  expect(errors).toEqual([]);
});

test('? opens help on Prep, Kitchen, Shop, Report, Upgrades and Build', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const openHelp = async (
    id: string,
    x: number,
    y: number,
    capture?: string,
    expected = 'KEYS',
  ) => {
    await clickNative(page, x, y);
    // A click that lands while the one-time callout is still settling may only
    // dismiss it; retry once before asserting help opened.
    try {
      await expect
        .poll(() => snapshot(page), { timeout: 2_000 })
        .toMatchObject({
          open: 'help',
          id,
        });
    } catch {
      await clickNative(page, x, y);
    }
    await expect.poll(() => snapshot(page)).toMatchObject({ open: 'help', id });
    const text = (await snapshot(page)).text ?? '';
    expect(text, id).toContain(expected);
    expect(text.length).toBeGreaterThan(20);
    if (capture) await shot(page, info, capture);
    await clickNative(page, x, y);
    await expect.poll(() => snapshot(page)).toMatchObject({ open: null, id: null });
  };

  await page.goto('/');
  await flag(page, 'titleReady');
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await flag(page, 'prepReady');
  await openHelp('prep', 94, 22);
  // The keyboard shortcut must work with no overlay open (callout already dismissed).
  await page.keyboard.press('h');
  await expect.poll(() => snapshot(page)).toMatchObject({ open: 'help', id: 'prep' });
  await page.waitForTimeout(200); // Phaser drains DOM key events once per frame
  await page.keyboard.press('h');
  await expect.poll(() => snapshot(page)).toMatchObject({ open: null });

  await page.evaluate(() => (window as unknown as W).__nyanPrep!.openShop());
  await flag(page, 'serviceReady');
  await openHelp('kitchen', 15, 235, 'help-kitchen', 'TOUCH');

  await page.evaluate(() => (window as unknown as W).__nyanService!.openDoors());
  await flag(page, 'shopInSession');
  await openHelp('shop', 242, 12);

  await page.evaluate(() => (window as unknown as W).__nyanShop!.setSpeed(24));
  await page.waitForFunction(
    () => (window as unknown as W).__nyanSession!.state.lastReport?.day === 1,
    undefined,
    { timeout: 60_000 },
  );
  await flag(page, 'reportReady');
  await openHelp('report', 10, 10);

  await page.evaluate(() => (window as unknown as W).__nyanReport!.upgrades());
  await flag(page, 'upgradesReady');
  await openHelp('upgrades', 242, 12);

  const build = await page.context().newPage();
  await build.goto('/?scene=shop&mode=build');
  await build.waitForFunction(
    () => (window as unknown as W).__nyan?.registry.get('shopReady') === true,
    undefined,
    { timeout: 40_000 },
  );
  const box = (await build.locator('canvas').boundingBox())!;
  const k = box.width / 480;
  await build.waitForTimeout(300);
  await build.mouse.click(box.x + 242 * k, box.y + 12 * k);
  await expect
    .poll(() => build.evaluate(() => (window as unknown as W).__nyanCoach!.snapshot()))
    .toMatchObject({ open: 'help', id: 'build' });
  // Shop/Build use a zoomed world camera plus a HUD camera: overlay objects must be hidden
  // from the world camera or they are drawn twice (once transformed on top of the map).
  const doubled = await build.evaluate(() => {
    const game = (window as unknown as { __nyan: { scene: { getScene(k: string): unknown } } })
      .__nyan;
    const scene = game.scene.getScene('ShopScene') as {
      children: { list: { depth: number; cameraFilter: number }[] };
      cameras: { main: { id: number } };
    };
    const overlay = scene.children.list.filter((o) => o.depth === 950 || o.depth === 951);
    const drawnByWorld = overlay.filter((o) => (o.cameraFilter & scene.cameras.main.id) === 0);
    return { overlay: overlay.length, drawnByWorld: drawnByWorld.length };
  });
  expect(doubled.overlay).toBeGreaterThan(3);
  expect(doubled.drawnByWorld).toBe(0);
  await shot(build, info, 'help-build');
  await build.close();

  expect(errors).toEqual([]);
});

/**
 * Read the actual boxes of the scene's live UI objects from Phaser's display list.
 * Overlay objects (depth >= 900, where the coach banner lives) are excluded, so the
 * result is independent of CALLOUT's constants. Text and button containers cover
 * every header, order strip, panel line and footer control that must stay clear.
 */
const siblingBoxes = (page: Page): Promise<UiBox[]> =>
  page.evaluate(() => {
    const scenes = (window as unknown as W).__nyan!.scene.getScenes(true);
    const boxes: UiBox[] = [];
    for (const s of scenes) {
      for (const o of s.children.list) {
        if ((o.depth ?? 0) >= 900) continue;
        if (o.type !== 'Text' && o.type !== 'Container') continue;
        let b: { x: number; y: number; width: number; height: number } | null = null;
        // Container.getBounds() in Phaser 4 can return only the first child's
        // text, not the button face. Prefer the explicit face size when present.
        if (o.type === 'Container' && o.width && o.height) {
          b = {
            x: o.x ?? 0,
            y: o.y ?? 0,
            width: o.width,
            height: o.height,
          };
        } else if (typeof o.getBounds === 'function') {
          try {
            b = o.getBounds();
          } catch {
            /* a graphics-backed container may have no bounds */
          }
        }
        if (!b || b.width <= 0 || b.height <= 0) continue;
        boxes.push({
          type: o.type,
          label: o.text || o.list?.[1]?.text || o.name || '',
          x: b.x,
          y: b.y,
          w: b.width,
          h: b.height,
        });
      }
    }
    return boxes;
  });

/** Intersection area in native coordinates; zero means the two boxes are clear. */
const overlap = (
  a: { id: string; x: number; y: number; w: number; h: number } | null,
  b: UiBox,
): number => {
  if (!a) return 0;
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

test('callout banners clear real scene UI boxes in landscape and portrait', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await flag(page, 'titleReady');
  await page.evaluate(async () => {
    await (window as unknown as W).__nyanCoach!.reset();
  });
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await flag(page, 'prepReady');

  /** Assert against live sibling boxes, and that the banner is actually visible. */
  const clear = async (id: string) => {
    await expect.poll(() => snapshot(page)).toMatchObject({ open: 'callout', id });
    const snap = await snapshot(page);
    const r = snap.calloutBounds;
    expect(r, `${id} callout bounds`).not.toBeNull();
    expect(r!.id).toBe(id);
    expect(r!.w).toBeGreaterThan(0);
    expect(r!.h).toBeGreaterThan(0);
    const boxes = await siblingBoxes(page);
    // Empty text objects (message lines, measurement anchors) are not UI panels.
    const collisions = boxes.filter((b) => b.label.trim() !== '' && overlap(r, b) > 0);
    expect(
      collisions,
      `${id} callout ${JSON.stringify(r)} overlaps: ${JSON.stringify(collisions)}`,
    ).toEqual([]);
    return r!;
  };

  await clear('prep');
  await clickNative(page, 240, 180);

  await page.evaluate(() => (window as unknown as W).__nyanPrep!.openShop());
  await flag(page, 'serviceReady');
  await clear('kitchen');
  await clickNative(page, 240, 180);

  await page.evaluate(() => (window as unknown as W).__nyanService!.openDoors());
  await flag(page, 'shopInSession');
  await clear('shop');
  await clickNative(page, 240, 180);

  await page.evaluate(() => (window as unknown as W).__nyanShop!.setSpeed(24));
  await page.waitForFunction(
    () => (window as unknown as W).__nyanSession!.state.lastReport?.day === 1,
    undefined,
    { timeout: 60_000 },
  );
  await flag(page, 'reportReady');
  await clear('report');

  // Scene-switch consistency: dismissing the callout clears its bounds, and the
  // report "?" at (4,4) still opens help at (10,10) rather than dismissing.
  await clickNative(page, 240, 180);
  await expect.poll(() => snapshot(page)).toMatchObject({ open: null, id: null });
  expect((await snapshot(page)).calloutBounds).toBeNull();
  await clickNative(page, 10, 10);
  await expect.poll(() => snapshot(page)).toMatchObject({ open: 'help', id: 'report' });
  expect((await snapshot(page)).calloutBounds).toBeNull();
  await clickNative(page, 240, 180);
  await expect.poll(() => snapshot(page)).toMatchObject({ open: null, id: null });
  await page.evaluate(() => (window as unknown as W).__nyanReport!.upgrades());
  await flag(page, 'upgradesReady');
  // The upgrade callout was never covered by the old scalar gate; assert it too.
  await clear('upgrades');
});

/** Every non-overlay UI box also clears its siblings: no label runs onto a button. */
const expectNoBoxOverlaps = async (page: Page, label: string): Promise<void> => {
  const boxes = (await siblingBoxes(page)).filter((b) => b.label.trim() !== '');
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      expect(ox > 0 && oy > 0 ? ox * oy : 0, `${label}: "${a.label}" overlaps "${b.label}"`).toBe(
        0,
      );
    }
  }
};

test.describe('Prep header, Goals and message clear every sibling box', () => {
  for (const [w, h] of [
    [568, 320],
    [390, 844],
  ] as const) {
    test(`at ${w}x${h}, including the late shop`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      await flag(page, 'titleReady');
      await page.evaluate(async () => {
        await (window as unknown as W).__nyanCoach!.reset();
      });
      await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
      await flag(page, 'prepReady');
      await expect.poll(() => snapshot(page)).toMatchObject({ open: 'callout', id: 'prep' });
      await expectNoBoxOverlaps(page, `prep ${w}x${h}`);
      // Message line and the late-shop Goals hint (Grand Ramen Hall / 450 coins).
      await page.evaluate(() => {
        // Guaranteed Prep message (out of stock); update takes a full SimState.
        const win = window as unknown as W;
        const session = win.__nyanSession!;
        session.update({ ...session.state, stock: 0 } as typeof session.state);
        win.__nyanPrep!.openShop(); // refuses to open with no stock
        win.__nyanPrep!.refresh();
      });
      await expectNoBoxOverlaps(page, `prep message ${w}x${h}`);
      await page.evaluate(() => (window as unknown as W).__nyanGoals!.forceGrandOpening());
      await page.evaluate(() => (window as unknown as W).__nyanPrep!.refresh());
      await expectNoBoxOverlaps(page, `late shop ${w}x${h}`);
    });
  }
});

test('build callout clears real UI boxes in build mode', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await flag(page, 'titleReady');
  await page.evaluate(async () => {
    await (window as unknown as W).__nyanCoach!.reset();
  });
  const build = await page.context().newPage();
  await build.goto('/?scene=shop&mode=build');
  await build.waitForFunction(
    () => (window as unknown as W).__nyan?.registry.get('shopReady') === true,
    undefined,
    { timeout: 40_000 },
  );
  await expect
    .poll(() => build.evaluate(() => (window as unknown as W).__nyanCoach!.snapshot()))
    .toMatchObject({ open: 'callout', id: 'build' });
  const snap = await build.evaluate(() => (window as unknown as W).__nyanCoach!.snapshot());
  const boxes = await siblingBoxes(build);
  const collisions = boxes.filter(
    (b) => b.label.trim() !== '' && overlap(snap.calloutBounds, b) > 0,
  );
  expect(
    collisions,
    `build callout ${JSON.stringify(snap.calloutBounds)} overlaps: ${JSON.stringify(collisions)}`,
  ).toEqual([]);
  await build.close();
});

test('portrait kitchen callout clears real UI boxes at 390x844', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await flag(page, 'titleReady');
  await page.evaluate(async () => {
    await (window as unknown as W).__nyanCoach!.reset();
  });
  await page.evaluate(() => (window as unknown as W).__nyanTitle!.newGame());
  await flag(page, 'prepReady');
  await page.evaluate(() => (window as unknown as W).__nyanPrep!.openShop());
  await flag(page, 'serviceReady');
  await expect.poll(() => snapshot(page)).toMatchObject({ open: 'callout', id: 'kitchen' });
  const r = (await snapshot(page)).calloutBounds!;
  expect(r).not.toBeNull();
  const collisions = (await siblingBoxes(page)).filter(
    (b) => b.label.trim() !== '' && overlap(r, b) > 0,
  );
  expect(
    collisions,
    `portrait kitchen callout ${JSON.stringify(r)} overlaps: ${JSON.stringify(collisions)}`,
  ).toEqual([]);
});
