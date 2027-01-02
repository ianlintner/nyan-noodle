/**
 * Card t_185a8b87: responsive Large UI phone checks.
 * Covers HUD gear/meter spacing, morning card frames and independent picks,
 * Settings readout/controls/rotation/background-input lock, and the Grand Ramen
 * Hall promotion toast across normal and Large UI viewports.
 */
import { live } from '@nyan-noodle/sim';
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
  type Game,
  type Rect,
  type Size,
} from './catalogHarness';
import {
  expectFrames,
  expectHudClear,
  expectInside,
  expectMorningClear,
  expectMorningRulePixels,
  expectSettingsClear,
  safeScreen,
  type FullSnapshot,
  type V2Window,
} from './largeUiAssertions';

const TABLET: Size = { label: '820x1180', width: 820, height: 1180, dpr: 2, touch: true };
const HD_LAPTOP: Size = { label: '1366x768', width: 1366, height: 768, dpr: 1, touch: false };
const DESKTOP: Size = { label: '1920x1080', width: 1920, height: 1080, dpr: 1, touch: false };

const state = (page: Page) =>
  page.evaluate(() => (window as unknown as V2Window).__nyanV2.bridgeState());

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

async function rotate(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await expect
    .poll(async () => {
      const s = await fullSnap(page);
      return [s.cssW, s.cssH];
    })
    .toEqual([width, height]);
}

async function background(game: Game, spots: Rect[], balance: number, tag: string): Promise<void> {
  const { page } = game;
  const snapshot = await fullSnap(page);
  const active = snapshot.targets.map((t) => t.cssRect);
  for (const [i, target] of spots.entries()) {
    const spot = uncoveredPoint(target, active);
    expect(spot, `${tag}: exposed ${i === 0 ? 'card' : 'Shop'}`).not.toBeNull();
    await press(game, spot!.x, spot!.y);
    await page.waitForTimeout(150);
    expect(await phase(page), `${tag}: locked day`).toBe('morning');
    expect(await coins(page)).toBe(balance);
    expect(await ids(page)).toContain('settings.close');
    expect(await ids(page)).not.toContain('sheet.close');
  }
}

async function checkSettings(page: Page, pace: string, manualServe: boolean, muted: boolean) {
  await expect.poll(() => state(page)).toMatchObject({ pace, manualServe });
  await expect
    .poll(async () => (await drawn(page, 'settings.status'))?.replace(/\n/g, ' '))
    .toBe(`MUS 55 SFX 90 ${pace} ${manualServe ? 'TAP' : 'AUTO'}${muted ? ' MUTE' : ''}`);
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
  const low = { ...pocket, dpr: 1, label: '320x480-dpr1' };
  const fractional = { ...pocket, height: 568, dpr: 2.4, label: '320x568-dpr2.4' };
  const reported = { ...pocket, height: 568, dpr: 2, label: '320x568-dpr2' };
  const notched = { ...ANDROID, label: '360x640-insets' };
  const short = { ...pocket, width: 480, height: 320, label: '480x320' };
  const cases = [
    ...[low, fractional, short, { ...short, width: 780, label: '780x320' }].map((size) => ({
      size,
      largeUi: true,
      late: true,
    })),
    { size: reported, largeUi: true, late: true },
    { size: reported, largeUi: false, late: true },
    ...phoneCorners,
    ...otherScreens,
    { size: pocket, largeUi: false, late: false },
    { size: pocket, largeUi: true, late: true },
  ];
  for (const [idx, { size, largeUi, late }] of cases.entries()) {
    const tag = `${size.label}-${largeUi ? 'large' : 'normal'}-${late ? 'late' : 'early'}`;
    test(`${tag}: HUD, morning cards, and special pick stay framed`, async ({ browser }, info) => {
      const save = saveFile(
        size === low
          ? { ...wallet(LATE, 987654, 5), clock: { ...LATE.clock, day: 123456 } }
          : late
            ? LATE
            : EARLY,
      );
      await play(
        browser,
        info,
        size,
        save,
        async (game) => {
          const { page } = game;
          const v = await vpInfo(page);
          expect(v.largeUi).toBe(largeUi);
          const title = await fullSnap(page);
          expectInside(await rectOf(page, 'title.play'), safeScreen(title), `${tag} Play`);
          const caption = title.texts.find((t) => t.id === 'title.play.label')!;
          expectInside(caption.cssRect, caption.parentRect, `${tag} Play label`);
          expect(await drawn(page, caption.id)).toBe(caption.text);
          await tap(game, 'title.play');
          await waitPhase(page, 'morning');
          await expect.poll(() => ids(page)).toContain('morning.card.2');
          await capture(page, `${tag}--morning`);

          const s = await fullSnap(page);
          expectHudClear(s, `${tag} morning`);
          await expectFrames(page, s);
          expectMorningClear(s, size.touch, `${tag} morning`);
          await expectMorningRulePixels(page, s, `${tag} morning`);

          // Cycle all three card slots (0, 1, 2) across normal and Large UI so every card is independently tapped.
          const pickIdx = idx % 3;
          const special = live.dealMorningSpecials(save.state.seed, save.state.clock.day)[pickIdx]!;
          const titleById = {
            'extra-chashu': 'Chashu',
            'regulars-night': 'Regulars',
            'cozy-broth': 'Cozy broth',
          };
          expect(await drawn(page, `morning.card.${pickIdx}.visual.title`)).toBe(
            titleById[special],
          );
          expect(await drawn(page, `morning.card.${pickIdx}.tag`)).toBe(titleById[special]);
          expect(await drawn(page, 'hud.coins')).toBe(String(save.state.economy.fishCoins));
          expect(await drawn(page, 'hud.day')).toBe(`D${save.state.clock.day}`);
          const beforeCoins = await coins(page);
          await tap(game, `morning.card.${pickIdx}`);
          await waitPhase(page, 'service');
          expect((await state(page)).special).toBe(special);
          expect(await coins(page), `${tag}: picking special does not spend coins`).toBe(
            beforeCoins,
          );
          expectHudClear(await fullSnap(page), `${tag} service`);
        },
        largeUi,
      );
    });
  }

  for (const size of [ANDROID, PHONE, notched, low, pocket]) {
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
            if (size === notched || size === pocket) {
              await page.addStyleTag({
                content: `@media (orientation:portrait) { :root {--nyan-safe-top:20px;} }
              @media (orientation:landscape) { :root {--nyan-safe-left:59px;--nyan-safe-right:59px;--nyan-safe-bottom:21px;} }`,
              });
              await page.evaluate(() => window.dispatchEvent(new Event('resize')));
              await expect.poll(async () => (await fullSnap(page)).safe.top).toBe(20);
            }
            // Measure the real landscape targets before opening the modal.
            await rotate(page, size.height, size.width);
            const landscape = await fullSnap(page);
            if (size === notched || size === pocket)
              expect(landscape.safe).toMatchObject({ left: 59, right: 59, bottom: 21 });
            await expectFrames(page, landscape);
            expectMorningClear(landscape, size.touch, `${tag} landscape`);
            await expectMorningRulePixels(page, landscape, `${tag} landscape`);
            const landSpots = [
              await rectOf(page, 'morning.card.0'),
              await rectOf(page, 'morning.catalog'),
            ];
            await rotate(page, size.width, size.height);
            const card0 = await rectOf(page, 'morning.card.0');
            const shopBtn = await rectOf(page, 'morning.catalog');
            const balanceBefore = await coins(page);

            await tap(game, 'hud.gear');
            await expect.poll(() => ids(page)).toContain('settings.close');
            await capture(page, `${tag}--settings`);

            const opened = await fullSnap(page);
            expectHudClear(opened, `${tag} settings`);
            expectSettingsClear(opened, size.touch, `${tag} settings open`, false);
            await checkSettings(page, '1.5x', true, false);

            // Exercise live Settings controls, including MUTE (longest readout) and serve toast.
            await tap(game, 'settings.mute');
            await checkSettings(page, '1.5x', true, true);
            await tap(game, 'settings.pace');
            await checkSettings(page, '1x', true, true);
            await tap(game, 'settings.serve');
            await checkSettings(page, '1x', false, true);
            expect((await drawn(page, 'settings.toast.body'))?.replace(/\n/g, ' ')).toBe(
              'Takes effect tomorrow',
            );
            const afterControls = await fullSnap(page);
            const statusDrawn = await drawn(page, 'settings.status');
            await capture(page, `${tag}--settings-muted-toast`);

            expectSettingsClear(afterControls, size.touch, `${tag} settings muted + toast`, true);
            expect(statusDrawn).toBe(
              afterControls.texts.find((t) => t.id === 'settings.status')?.text,
            );

            // Background input is locked while Settings is open: tapping old card/shop spots
            // (outside any active Settings button) does not start the day or open the shop.
            await background(game, [card0, shopBtn], balanceBefore, tag);
            await rotate(page, size.height, size.width);
            await capture(page, `${tag}--settings-rotated`);
            const rotated = await fullSnap(page);
            await expectFrames(page, rotated);
            expectHudClear(rotated, `${tag} settings rotated`);
            expectSettingsClear(rotated, size.touch, `${tag} settings rotated`, true);
            expect((await vpInfo(page)).sceneStarts).toBe(1);

            await background(game, landSpots, balanceBefore, `${tag} rotated`);
            await checkSettings(page, '1x', false, true);
            await rotate(page, size.width, size.height);
            const restored = await fullSnap(page);
            await expectFrames(page, restored);
            expectHudClear(restored, `${tag} settings portrait again`);
            expectSettingsClear(restored, size.touch, `${tag} settings portrait again`, true);
            await background(game, [card0, shopBtn], balanceBefore, `${tag} restored`);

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

  for (const size of [ANDROID, PHONE, low, pocket, { ...pocket, height: 640, label: '320x640' }]) {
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

            const screen = safeScreen(s);
            expect(await drawn(page, 'catalog.title')).toBe('Catalogue');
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

            await expect.poll(() => drawn(page, 'tier.celebration.body')).toBeUndefined();
            const after = await fullSnap(page);
            const persistent = after.texts.find((t) => t.id === 'catalog.status')!;
            expect(persistent.text.replace(/\n/g, ' ')).toBe('Welcome to Grand Ramen Hall!');
            expect(await drawn(page, persistent.id)).toBe(persistent.text);
            expectInside(persistent.cssRect, persistent.parentRect, `${tag} persistent status`);
            expectInside(persistent.cssRect, safeScreen(after), `${tag} persistent status`);
            await capture(page, `${tag}--persistent`);
            const afterUpgradeCoins = await coins(page);
            if ((size === pocket || size === low) && largeUi) {
              await rotate(page, size.height, size.width);
              const rotated = await fullSnap(page);
              const message = rotated.texts.find((t) => t.id === 'catalog.status')!;
              expect(message.text.replace(/\n/g, ' ')).toBe('Welcome to Grand Ramen Hall!');
              expect(await drawn(page, message.id)).toBe(message.text);
              expectInside(message.cssRect, message.parentRect, `${tag} rotated status`);
              await expectCleanSheet(page, `${tag} rotated sheet`);
              await rotate(page, size.width, size.height);
              await tap(game, 'catalog.page.next');
              expect(await drawn(page, 'catalog.card.0.title')).toBe('Add Seats');
              await expectCleanSheet(page, `${tag} remaining expansion`);
              await tap(game, 'catalog.page.prev');
              expect(await drawn(page, 'catalog.card.0.title')).toBe('Grand Ramen Hall');
            }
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
