/**
 * Card t_185a8b87: responsive Large UI phone checks.
 * Covers HUD gear/meter spacing, morning card frames and independent picks,
 * Settings readout/controls/rotation/background-input lock, and the Grand Ramen
 * Hall promotion toast across normal and Large UI viewports.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '../browserTest';
import {
  ANDROID,
  EARLY,
  LATE,
  PHONE,
  PHONE_WIDE,
  coins,
  drawn,
  expectCleanSheet,
  ids,
  openShop,
  phase,
  play,
  press,
  rectOf,
  saveFile,
  tap,
  waitPhase,
  wallet,
  type Rect,
  type Size,
} from './catalogHarness';
import {
  expectHudClear,
  expectInside,
  expectMorningClear,
  expectSettingsClear,
  type FullSnapshot,
} from './largeUiAssertions';

const TABLET: Size = { label: '820x1180', width: 820, height: 1180, dpr: 2, touch: true };
const HD_LAPTOP: Size = { label: '1366x768', width: 1366, height: 768, dpr: 1, touch: false };
const DESKTOP: Size = { label: '1920x1080', width: 1920, height: 1080, dpr: 1, touch: false };

type V2Window = {
  __nyanUi: { snapshot: () => FullSnapshot };
  __nyanV2: {
    sceneStarts: number;
    viewport: () => { uiZoom: number; effDpr: number; uiW: number; uiH: number; largeUi: boolean };
  };
};

const fullSnap = (page: Page): Promise<FullSnapshot> =>
  page.evaluate(() => (window as unknown as V2Window).__nyanUi.snapshot());

const vpInfo = (page: Page) =>
  page.evaluate(() => ({
    sceneStarts: (window as unknown as V2Window).__nyanV2.sceneStarts,
    ...(window as unknown as V2Window).__nyanV2.viewport(),
  }));

const pointIn = (x: number, y: number, r: Rect): boolean =>
  x >= r.x - 1 && x <= r.x + r.w + 1 && y >= r.y - 1 && y <= r.y + r.h + 1;

/** Pick a point inside `target` that does not land on any currently active modal control. */
function uncoveredPoint(target: Rect, active: readonly Rect[]): { x: number; y: number } | null {
  for (const fx of [0.5, 0.2, 0.8, 0.1, 0.9]) {
    for (const fy of [0.5, 0.15, 0.85, 0.3, 0.7]) {
      const x = target.x + target.w * fx;
      const y = target.y + target.h * fy;
      if (!active.some((r) => pointIn(x, y, r))) return { x, y };
    }
  }
  return null;
}

async function capture(page: Page, name: string): Promise<void> {
  const dir = process.env.LARGE_UI_SHOT_DIR;
  if (!dir) return;
  await fs.mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
}

test.describe('v2 Large UI responsive phone layout (t_185a8b87)', () => {
  test.setTimeout(120_000);

  const phoneCorners = [ANDROID, PHONE].flatMap((size) =>
    [false, true].flatMap((largeUi) => [false, true].map((late) => ({ size, largeUi, late }))),
  );
  const otherScreens = [PHONE_WIDE, TABLET, HD_LAPTOP, DESKTOP].flatMap((size) =>
    [false, true].map((largeUi) => ({ size, largeUi, late: false })),
  );

  const pocket: Size = { label: '320x480', width: 320, height: 480, dpr: 3, touch: true };
  const cases = [
    ...phoneCorners,
    ...otherScreens,
    { size: pocket, largeUi: false, late: false },
    { size: pocket, largeUi: true, late: true },
  ];
  for (const [idx, { size, largeUi, late }] of cases.entries()) {
    const tag = `${size.label}-${largeUi ? 'large' : 'normal'}-${late ? 'late' : 'early'}`;
    test(`${tag}: HUD, morning cards, and special pick stay framed`, async ({ browser }, info) => {
      const save = saveFile(late ? LATE : EARLY);
      await play(
        browser,
        info,
        size,
        save,
        async (game) => {
          const { page } = game;
          const v = await vpInfo(page);
          expect(v.largeUi).toBe(largeUi);
          await tap(game, 'title.play');
          await waitPhase(page, 'morning');
          await expect.poll(() => ids(page)).toContain('morning.card.2');
          await capture(page, `${tag}--morning`);

          const s = await fullSnap(page);
          expectHudClear(s, `${tag} morning`);
          expectMorningClear(s, size.touch, `${tag} morning`);

          // Cycle all three card slots (0, 1, 2) across normal and Large UI so every card is independently tapped.
          const pickIdx = idx % 3;
          const beforeCoins = await coins(page);
          await tap(game, `morning.card.${pickIdx}`);
          await waitPhase(page, 'service');
          expect(await coins(page), `${tag}: picking special does not spend coins`).toBe(
            beforeCoins,
          );
          expectHudClear(await fullSnap(page), `${tag} service`);
        },
        largeUi,
      );
    });
  }

  for (const size of [ANDROID, PHONE]) {
    for (const largeUi of [true, false]) {
      const tag = `${size.label}-${largeUi ? 'large' : 'normal'}`;
      test(`${tag}: Settings readout, controls, lock and rotation stay framed`, async ({
        browser,
      }, info) => {
        await play(
          browser,
          info,
          size,
          saveFile(LATE),
          async (game) => {
            const { page } = game;
            await tap(game, 'title.play');
            await waitPhase(page, 'morning');
            await expect.poll(() => ids(page)).toContain('morning.card.2');
            const card0 = await rectOf(page, 'morning.card.0');
            const shopBtn = await rectOf(page, 'morning.catalog');
            const balanceBefore = await coins(page);

            await tap(game, 'hud.gear');
            await expect.poll(() => ids(page)).toContain('settings.close');
            await capture(page, `${tag}--settings`);

            const opened = await fullSnap(page);
            expectHudClear(opened, `${tag} settings`);
            expectSettingsClear(opened, size.touch, `${tag} settings open`);

            // Exercise live Settings controls, including MUTE (longest readout) and serve toast.
            await tap(game, 'settings.mute');
            await tap(game, 'settings.pace');
            await tap(game, 'settings.serve');
            await expect
              .poll(() => drawn(page, 'settings.status'))
              .toMatch(/MUS \d+ SFX \d+[\s\n]+1(\.5)?x (AUTO|TAP) MUTE/);
            const afterControls = await fullSnap(page);
            const statusDrawn = await drawn(page, 'settings.status');
            await capture(page, `${tag}--settings-muted-toast`);

            expectSettingsClear(afterControls, size.touch, `${tag} settings muted + toast`);
            expect(statusDrawn).toBe(
              afterControls.texts.find((t) => t.id === 'settings.status')?.text,
            );

            // Background input is locked while Settings is open: tapping old card/shop spots
            // (outside any active Settings button) does not start the day or open the shop.
            const activeRects = afterControls.targets.map((t) => t.cssRect);
            const cardSpot = uncoveredPoint(card0, activeRects);
            const shopSpot = uncoveredPoint(shopBtn, activeRects);
            expect(cardSpot, `${tag}: uncovered card0 spot`).not.toBeNull();
            await press(game, cardSpot!.x, cardSpot!.y);
            if (shopSpot) await press(game, shopSpot.x, shopSpot.y);
            await page.waitForTimeout(150);
            expect(await phase(page), `${tag}: background tap does not start day`).toBe('morning');
            expect(await coins(page), `${tag}: balance unchanged`).toBe(balanceBefore);
            expect(await ids(page), `${tag}: settings still owns input`).toContain(
              'settings.close',
            );

            // Rotate to landscape while Settings stays open, then back to portrait.
            const land = { width: size.height, height: size.width };
            await page.setViewportSize(land);
            await page.waitForFunction(
              ({ w, h }) => {
                const s = (window as unknown as V2Window).__nyanUi.snapshot();
                return Math.round(s.cssW) === w && Math.round(s.cssH) === h;
              },
              { w: land.width, h: land.height },
            );
            await capture(page, `${tag}--settings-rotated`);
            const rotated = await fullSnap(page);
            expectHudClear(rotated, `${tag} settings rotated`);
            expectSettingsClear(rotated, size.touch, `${tag} settings rotated`);
            expect((await vpInfo(page)).sceneStarts).toBe(1);

            await page.setViewportSize({ width: size.width, height: size.height });
            await page.waitForFunction(
              ({ w, h }) => {
                const s = (window as unknown as V2Window).__nyanUi.snapshot();
                return Math.round(s.cssW) === w && Math.round(s.cssH) === h;
              },
              { w: size.width, h: size.height },
            );
            const restored = await fullSnap(page);
            expectHudClear(restored, `${tag} settings portrait again`);
            expectSettingsClear(restored, size.touch, `${tag} settings portrait again`);

            await tap(game, 'settings.close');
            await expect.poll(() => ids(page)).toContain('morning.card.2');
            expect(await phase(page)).toBe('morning');
            expect(await coins(page)).toBe(balanceBefore);
          },
          largeUi,
        );
      });
    }
  }

  for (const size of [ANDROID, PHONE]) {
    for (const largeUi of [true, false]) {
      const tag = `${size.label}-${largeUi ? 'large' : 'normal'}`;
      test(`${tag}: Grand Ramen Hall tier-up toast shows full W-to-! message`, async ({
        browser,
      }, info) => {
        const save = saveFile(wallet(LATE, 98765, 5));
        await play(
          browser,
          info,
          size,
          save,
          async (game) => {
            const { page } = game;
            await openShop(game);
            await tap(game, 'catalog.tab.3');
            await tap(game, 'catalog.card.0.cta');
            await expect
              .poll(async () => (await drawn(page, 'tier.celebration.body'))?.replace(/\n/g, ' '))
              .toBe('Welcome to Grand Ramen Hall!');
            // Read the audit snapshot immediately so screenshot encoding cannot outlast the 2.5s toast.
            const s = await fullSnap(page);
            const toastDrawn = await drawn(page, 'tier.celebration.body');
            await capture(page, `${tag}--tier-up`);

            const screen: Rect = { x: 0, y: 0, w: s.cssW, h: s.cssH };
            expectHudClear(s, `${tag} tier-up`);
            await expectCleanSheet(page, `${tag} tier-up sheet`);

            const toastFrame = s.copy.find((c) => c.id === 'tier.celebration');
            const toastText = s.texts.find((t) => t.id === 'tier.celebration.body');
            expect(toastFrame, `${tag}: tier.celebration frame`).toBeDefined();
            expect(toastText, `${tag}: tier.celebration.body`).toBeDefined();
            expectInside(toastFrame!.cssRect, screen, `${tag}: tier.celebration frame`);
            expectInside(toastText!.cssRect, toastText!.parentRect, `${tag}: toast text in frame`);
            expectInside(toastText!.cssRect, screen, `${tag}: toast text on screen`);
            expect(toastText!.text.replace(/\n/g, ' ')).toBe('Welcome to Grand Ramen Hall!');
            expect(toastDrawn).toBe(toastText!.text);

            const afterUpgradeCoins = await coins(page);
            await tap(game, 'sheet.close');
            await expect.poll(() => ids(page)).toContain('morning.card.2');
            expect(await phase(page), `${tag}: closing shop does not start day`).toBe('morning');
            expect(await coins(page), `${tag}: no extra purchase on close`).toBe(afterUpgradeCoins);
          },
          largeUi,
        );
      });
    }
  }
});
