import { expect, test, type Page } from '@playwright/test';

interface NyanWindow {
  __nyan?: {
    registry: { get(k: string): unknown };
    renderer: {
      snapshotPixel(
        x: number,
        y: number,
        cb: (c: { red: number; green: number; blue: number }) => void,
      ): void;
    };
    scene: { getScenes(active: boolean): SceneLike[] };
  };
}

interface SceneLike {
  children: {
    list: {
      texture?: { key?: string };
      frame?: { name?: string };
      x?: number;
      y?: number;
      text?: string;
      type?: string;
    }[];
  };
}

interface TitleWindow {
  __nyanTitle?: {
    toggleAudioPanel(): void;
    audio(): { settings: { muted: boolean } };
  };
}

const titleScene = (page: Page) =>
  page.evaluate(() => {
    const scene = (window as unknown as NyanWindow).__nyan!.scene.getScenes(true)[0]!;
    return {
      bowls: scene.children.list
        .filter((o) => o.frame?.name?.startsWith('food/bowl_'))
        .map((o) => ({ frame: o.frame!.name!, x: o.x!, y: o.y! })),
      labels: scene.children.list.flatMap((o) =>
        o.type === 'Container'
          ? ((o as unknown as { list: { text?: string }[] }).list ?? [])
              .map((child) => child.text)
              .filter((t): t is string => typeof t === 'string')
          : typeof o.text === 'string'
            ? [o.text]
            : [],
      ),
    };
  });

test('boot scene renders palette swatches and panel', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?scene=boot&sharp=full');
  await page.waitForFunction(
    () => (window as unknown as NyanWindow).__nyan?.registry.get('bootReady') === true,
  );
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveCount(1);
  const size = await canvas.evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
  // 1280x720 holds 2.67 device pixels per native pixel, so the canvas is drawn at 3x.
  expect(size).toEqual({ w: 1440, h: 810 });

  // Sample rendered pixels: first swatch (ink) and the sample panel body (cream).
  const sample = (x: number, y: number) =>
    page.evaluate(
      ([px, py]) =>
        new Promise<number[]>((resolve) => {
          const game = (window as unknown as NyanWindow).__nyan!;
          requestAnimationFrame(() =>
            game.renderer.snapshotPixel(px as number, py as number, (c) =>
              resolve([c.red, c.green, c.blue]),
            ),
          );
        }),
      [x, y],
    );
  expect(await sample(16 * 3, 16 * 3)).toEqual([0x2b, 0x1d, 0x2e]);
  expect(await sample(400 * 3, 100 * 3)).toEqual([0xff, 0xf3, 0xd6]);

  await page.screenshot({ path: 'test-results/boot.png' });
  expect(errors).toEqual([]);
});

test('title screen shows unoccluded ramen bowls and a stateful Sound button', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.waitForFunction(
    () => (window as unknown as NyanWindow).__nyan?.registry.get('titleReady') === true,
  );
  await page.waitForTimeout(200);

  const scene = await titleScene(page);
  // Menu panel bounds: x 164..316, y 78..198. Bowls must be outside it.
  expect(scene.bowls.length).toBeGreaterThanOrEqual(2);
  for (const bowl of scene.bowls) {
    expect(bowl.x < 164 - 20 || bowl.x > 316 + 20 || bowl.y > 198).toBe(true);
  }
  expect(scene.bowls.some((b) => b.frame === 'food/bowl_shoyu')).toBe(true);
  expect(scene.bowls.some((b) => b.frame === 'food/bowl_miso')).toBe(true);
  expect(scene.labels).toContain('Sound');
  expect(scene.labels).not.toContain('Muted');
  expect(scene.labels).toContain('Welcome!');
  await page.screenshot({ path: 'test-results/title-classic-1280.png' });

  // Open the audio panel and mute through its real button, then verify the
  // top-right Sound button flips to Muted without reopening the panel.
  await page.setViewportSize({ width: 960, height: 540 });
  await page.evaluate(() => (window as unknown as TitleWindow).__nyanTitle!.toggleAudioPanel());
  const box = (await page.locator('canvas').boundingBox())!;
  const k = box.width / 480;
  await page.mouse.click(box.x + 400 * k, box.y + 163 * k);
  await page.waitForTimeout(120);
  const mutedScene = await titleScene(page);
  expect(mutedScene.labels).toContain('Muted');
  expect(mutedScene.labels).not.toContain('Sound');
  expect(
    await page.evaluate(
      () => (window as unknown as TitleWindow).__nyanTitle!.audio().settings.muted,
    ),
  ).toBe(true);
  await page.screenshot({ path: 'test-results/title-classic-audio-960.png' });
  expect(errors).toEqual([]);
});
