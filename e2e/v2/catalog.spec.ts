/** NN-G4.4 catalogue on every checked screen, normal and large UI, early and late game. */
import { expect, test } from '../browserTest';
import {
  ANDROID,
  CHECKED,
  PHONE,
  PHONE_WIDE,
  coins,
  EARLY,
  LATE,
  OTHER_REFERENCE,
  drawn,
  expectCleanSheet,
  expectTray,
  finishDay,
  ids,
  play,
  press,
  rectOf,
  saveFile,
  shot,
  tap,
  waitPhase,
  wallet,
  type Game,
  type Rect,
  type Size,
} from './catalogHarness';

const TABS = ['recipes', 'kitchen', 'staff', 'expand'];
type Case = { size: Size; largeUi: boolean; late: boolean };
const corners: Case[] = CHECKED.flatMap((size) =>
  [false, true].flatMap((largeUi) => [false, true].map((late) => ({ size, largeUi, late }))),
);
// CI walks two corners per screen; CATALOG_FULL=1 walks all four.
const walked = corners.filter((c) => process.env.CATALOG_FULL === '1' || c.largeUi === c.late);
const cases: Case[] = [
  ...walked,
  ...OTHER_REFERENCE.map((size) => ({ size, largeUi: false, late: false })),
];

test.describe('v2 catalogue screens (NN-G4.4)', () => {
  for (const { size, largeUi, late } of cases) {
    const name = `${size.label}-${largeUi ? 'large' : 'normal'}-${late ? 'late' : 'early'}`;
    test(`${name}: morning, every tab, settings and closing report`, async ({ browser }, info) => {
      test.setTimeout(120_000);
      const save = saveFile(late ? LATE : EARLY);
      await play(
        browser,
        info,
        size,
        save,
        async (game) => {
          const { page } = game;
          await tap(game, 'title.play');
          await waitPhase(page, 'morning');
          await expect.poll(() => ids(page)).toContain('morning.catalog');
          await shot(page, `${name}--morning`);
          await expectTray(page, `${name} morning`, [
            'morning.card.0',
            'morning.card.1',
            'morning.card.2',
          ]);
          await tap(game, 'morning.catalog');
          for (const [i, tab] of TABS.entries()) {
            await tap(game, `catalog.tab.${i}`);
            await expect.poll(() => drawn(page, 'catalog.card.0.title')).toBeTruthy();
            await expectCleanSheet(page, `${name} ${tab}`);
            await shot(page, `${name}--${tab}`);
            if (tab !== 'staff' || !late) {
              expect(await ids(page), `${tab} has one page`).not.toContain('catalog.page.next');
              continue;
            }
            await tap(game, 'catalog.page.next');
            await expect.poll(() => drawn(page, 'catalog.card.0.title')).toBe('Kiki');
            await expectCleanSheet(page, `${name} staff page 2`);
            await shot(page, `${name}--staff-2`);
            const on = await ids(page);
            expect(on).not.toContain('catalog.page.next');
            expect(on).toContain('catalog.page.prev');
          }
          // Settings replaces the sheet; the tray stays away until both are closed.
          await tap(game, 'hud.gear');
          await expect.poll(() => ids(page)).toContain('settings.close');
          const open = await ids(page);
          expect(open.filter((id) => /^(catalog|sheet|morning)\./.test(id))).toEqual([]);
          await shot(page, `${name}--settings`);
          await tap(game, 'settings.close');
          await tap(game, 'morning.catalog');
          await tap(game, 'sheet.close');
          await tap(game, 'morning.card.0');
          await waitPhase(page, 'service');
          await finishDay(page);
          await expect.poll(() => ids(page)).toContain('closing.catalog');
          await shot(page, `${name}--closing`);
          await expectTray(page, `${name} closing`, ['closing.nextDay', 'closing.settings']);
          await tap(game, 'closing.catalog');
          await tap(game, 'catalog.tab.3');
          await expectCleanSheet(page, `${name} closing sheet`);
          await tap(game, 'sheet.close');
          await tap(game, 'closing.settings');
          await expect.poll(() => ids(page)).toContain('settings.close');
          const covered = await ids(page);
          expect(covered.filter((id) => /^(closing|counter)\./.test(id))).toEqual([]);
          await tap(game, 'settings.close');
          await tap(game, 'closing.nextDay');
          await waitPhase(page, 'morning');
        },
        largeUi,
      );
    });
  }
});

// The closing Shop target can become a live price button under a resting pointer.
const desktop: Size = { label: '1366x768', width: 1366, height: 768, dpr: 1, touch: false };
const closingCases = [
  { size: desktop, large: false, slot: 1, cost: 60 },
  { size: PHONE_WIDE, large: true, slot: 1, cost: 60 },
  { size: PHONE, large: true, slot: 0, cost: 30 },
  // Only the bottom edge of Shop is over the price on this screen.
  { size: ANDROID, large: false, slot: 1, cost: 60 },
];

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Real CDP presses with explicit event times: slow frames cannot change the gesture. */
async function sequence(game: Game, steps: { x: number; y: number; ms: number; hold?: number }[]) {
  const cdp = await game.page.context().newCDPSession(game.page);
  const start = Date.now() / 1000;
  try {
    for (const { x, y, ms, hold = 20 } of steps) {
      const down = start + ms / 1000;
      const up = down + hold / 1000;
      if (game.size.touch) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
          timestamp: down,
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
          timestamp: up,
        });
      } else {
        const mouse = { x, y, button: 'left', clickCount: 1 } as const;
        await cdp.send('Input.dispatchMouseEvent', {
          ...mouse,
          type: 'mousePressed',
          timestamp: down,
        });
        await cdp.send('Input.dispatchMouseEvent', {
          ...mouse,
          type: 'mouseReleased',
          timestamp: up,
        });
      }
      // Phaser adds rebuilt hit targets on the next frame. A faster CDP loop would
      // sometimes hit nothing, making a missing purchase guard look like a pass.
      await game.page.evaluate(
        () =>
          new Promise<void>((done) => {
            requestAnimationFrame(() => requestAnimationFrame(() => done()));
          }),
      );
    }
  } finally {
    await cdp.detach();
  }
}

async function toReport(game: Game) {
  await tap(game, 'title.play');
  await waitPhase(game.page, 'morning');
  await tap(game, 'morning.card.0');
  await waitPhase(game.page, 'service');
  await finishDay(game.page);
  return rectOf(game.page, 'closing.catalog');
}

test.describe('closing Shop gestures', () => {
  test.setTimeout(120_000);
  for (const { size, large, slot, cost } of closingCases) {
    test(`${size.label}: opening twice cannot buy a recipe`, async ({ browser }, info) => {
      await play(
        browser,
        info,
        size,
        saveFile(wallet(EARLY, 5000, 5)),
        async (game) => {
          const { page } = game;
          const shop = await toReport(game);
          const p = centre(shop);
          if (size === ANDROID) p.y = shop.y + shop.h - 4;
          const before = await coins(page);
          await sequence(game, [
            { ...p, ms: 0 },
            { ...p, ms: 150 },
          ]);
          await rectOf(page, 'sheet.close');
          expect(await coins(page), 'Shop must not buy a recipe').toBe(before);
          expect(await drawn(page, 'catalog.status')).toBeUndefined();
          await shot(page, `${size.label}--closing-double`);
          // Prove it really is an enabled price at this exact spot, not blank parchment.
          await page.waitForTimeout(700);
          await press(game, p.x, p.y);
          await expect.poll(() => coins(page)).toBe(before - cost);
          expect(await drawn(page, `catalog.card.${slot}.info`)).toBe('Mastery');
        },
        large,
      );
    });
  }

  for (const size of [desktop, PHONE_WIDE]) {
    const large = size.touch;
    const save = saveFile(wallet({ ...EARLY, tierId: 'grand-hall' }, 5000, 5));
    test(`${size.label}: reopening Expand ignores a burst over Add Seats`, async ({
      browser,
    }, info) => {
      await play(
        browser,
        info,
        size,
        save,
        async (game) => {
          const { page } = game;
          await toReport(game);
          await tap(game, 'closing.catalog');
          await tap(game, 'catalog.tab.3');
          await tap(game, 'sheet.close');
          const p = centre(await rectOf(page, 'closing.catalog'));
          const before = await coins(page);
          await sequence(game, [
            { ...p, ms: 0 },
            { ...p, ms: 150 },
            { ...p, x: p.x - 4, ms: 410 },
            { ...p, ms: 610, hold: 550 },
          ]);
          expect(await drawn(page, 'catalog.card.1.title')).toBe('Add Seats');
          expect(await coins(page), 'Shop must not furnish the room').toBe(before);
          await shot(page, `${size.label}--closing-expand`);
          await page.waitForTimeout(1700);
          await press(game, p.x, p.y);
          await expect.poll(() => coins(page)).toBeLessThan(before - 60);
          expect(await drawn(page, 'catalog.status')).toMatch(/^Added /);
        },
        large,
      );
    });

    test(`${size.label}: changing tabs deliberately can reuse the Shop position`, async ({
      browser,
    }, info) => {
      const crew = { roster: LATE.staff.roster.slice(0, 2) };
      await play(
        browser,
        info,
        size,
        saveFile(wallet({ ...EARLY, staff: crew }, 5000, 5)),
        async (game) => {
          const { page } = game;
          const shop = centre(await toReport(game));
          await tap(game, 'closing.catalog');
          const kitchen = centre(await rectOf(page, 'catalog.tab.1'));
          const staff = centre(await rectOf(page, 'catalog.tab.2'));
          await tap(game, 'sheet.close');
          await rectOf(page, 'closing.catalog');
          const before = await coins(page);
          // Navigate away from Shop and back to that position for two different items.
          await sequence(game, [
            { ...shop, ms: 0 },
            { ...kitchen, ms: 100 },
            { ...shop, ms: 200 },
            { ...staff, ms: 300 },
            { ...shop, ms: 400 },
          ]);
          expect(await drawn(page, 'catalog.card.1.body')).toBe('L5');
          expect(await coins(page)).toBe(before - 70 - 160);
          await tap(game, 'catalog.tab.1');
          expect(await drawn(page, 'catalog.card.1.body')).toBe('L1');
        },
        large,
      );
    });

    test(`${size.label}: deliberate quick purchases still work`, async ({ browser }, info) => {
      await play(
        browser,
        info,
        size,
        saveFile(wallet(EARLY, 5000, 5)),
        async (game) => {
          const { page } = game;
          const shop = await toReport(game);
          await tap(game, 'closing.catalog');
          const first = centre(await rectOf(page, 'catalog.card.0.cta'));
          const second = centre(await rectOf(page, 'catalog.card.1.cta'));
          await tap(game, 'sheet.close');
          await rectOf(page, 'closing.catalog');
          const before = await coins(page);
          await sequence(game, [
            { ...centre(shop), ms: 0 },
            { ...first, ms: 120 },
            { ...second, ms: 230 },
            { ...second, ms: 390 },
            { ...second, ms: 760 },
          ]);
          expect(await coins(page)).toBe(before - 30 - 60);
          expect(await drawn(page, 'catalog.card.0.body')).toBe('L1');
          expect(await drawn(page, 'catalog.card.1.info')).toBe('Mastery');
          expect(await drawn(page, 'catalog.card.1.body')).toBe('L0');
        },
        large,
      );
    });
  }
});
