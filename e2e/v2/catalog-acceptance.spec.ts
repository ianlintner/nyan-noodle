/** NN-G4.4 catalogue as a player uses it: money, double taps, rotation, saves, seats. */
import { expect, test } from '../browserTest';
import { createSimState, masteryCost, type SimState } from '@nyan-noodle/sim';
import {
  ANDROID,
  EARLY,
  LATE,
  LAPTOP,
  PHONE,
  bridge,
  coins,
  drawn,
  expectCleanSheet,
  ids,
  openShop,
  phase,
  play,
  press,
  ready,
  rectOf,
  saveFile,
  shot,
  tap,
  waitPhase,
  wallet,
  finishDay,
  type Game,
} from './catalogHarness';

type Hooks = {
  __nyanV2: {
    bridgeState: () => { waitingSeats: readonly number[] };
    bridgeAdvance: (ms: number) => void;
  };
};
const RICH = saveFile(wallet(EARLY, 5000, 1));

/**
 * Two complete presses on the same spot, 90 ms apart. Sent over CDP without waiting for the
 * game, as a finger would: a slow test machine must not stretch them into two separate taps.
 */
async function doubleTap(game: Game, id: string): Promise<void> {
  const r = await rectOf(game.page, id);
  const [x, y] = [r.x + r.w / 2, r.y + r.h / 2];
  const cdp = await game.page.context().newCDPSession(game.page);
  const once = (): Promise<unknown>[] => {
    if (game.size.touch)
      return [
        cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
        cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
      ];
    const mouse = { x, y, button: 'left', clickCount: 1 } as const;
    return [
      cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' }),
      cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' }),
    ];
  };
  const first = once();
  await new Promise((done) => setTimeout(done, 90));
  await Promise.all([...first, ...once()]);
  await cdp.detach();
}

/** Stall with two of its four stools taken out. */
const shortOfSeats = (fishCoins: number): SimState => {
  const state = createSimState(42, 'stall');
  const stools = state.items.filter((i) => i.kind === 'stool').sort((a, b) => a.x - b.x);
  const drop = new Set(stools.slice(-2).map((i) => i.id));
  return wallet({ ...state, items: state.items.filter((i) => !drop.has(i.id)) }, fishCoins, 0);
};

test.describe('v2 catalogue play (NN-G4.4)', () => {
  test.setTimeout(120_000);

  for (const size of [PHONE, LAPTOP]) {
    test(`${size.label}: a double tap buys once, a later tap buys again`, async ({
      browser,
    }, info) => {
      await play(browser, info, size, RICH, async (game) => {
        const { page } = game;
        await tap(game, 'title.play');
        await waitPhase(page, 'morning');
        await doubleTap(game, 'morning.catalog');
        await rectOf(page, 'sheet.close');
        expect(await coins(page), 'opening the shop buys nothing').toBe(5000);
        await doubleTap(game, 'catalog.card.0.cta');
        await page.waitForTimeout(150);
        expect(await coins(page)).toBe(5000 - masteryCost(0));
        await page.waitForTimeout(600);
        await tap(game, 'catalog.card.0.cta');
        await expect.poll(() => coins(page)).toBe(5000 - masteryCost(0) - masteryCost(1));
      });
    });
  }

  test('360x640: a double tap on Close starts no day and skips no report', async ({
    browser,
  }, info) => {
    await play(browser, info, ANDROID, RICH, async (game) => {
      const { page } = game;
      await openShop(game);
      await doubleTap(game, 'sheet.close');
      await page.waitForTimeout(600);
      expect(await phase(page)).toBe('morning');
      await tap(game, 'morning.card.0');
      await waitPhase(page, 'service');
      await finishDay(page);
      await tap(game, 'closing.catalog');
      await doubleTap(game, 'sheet.close');
      await page.waitForTimeout(600);
      expect(await phase(page)).toBe('closing');
    });
  });

  test('390x844: one coin short does nothing; exact money buys', async ({ browser }, info) => {
    const price = masteryCost(0);
    for (const have of [price - 1, price]) {
      await play(browser, info, PHONE, saveFile(wallet(EARLY, have, 0)), async (game) => {
        const { page } = game;
        await openShop(game);
        expect(await drawn(page, 'catalog.card.0.note')).toBe(
          have < price ? 'Short 1c' : undefined,
        );
        // Miso needs a star first, whatever is in the wallet.
        expect(await drawn(page, 'catalog.card.1.note')).toBe('Need 1 star');
        await tap(game, 'catalog.card.1.cta');
        await tap(game, 'catalog.card.0.cta');
        await page.waitForTimeout(150);
        expect(await coins(page)).toBe(have < price ? have : 0);
      });
    }
  });

  test('rotating the phone moves skins and hit zones together', async ({ browser }, info) => {
    await play(browser, info, PHONE, RICH, async (game) => {
      const { page } = game;
      await openShop(game);
      const tall = await rectOf(page, 'catalog.card.0.cta');
      await page.setViewportSize({ width: 844, height: 390 });
      await expect.poll(async () => (await rectOf(page, 'catalog.card.0.cta')).w).not.toBe(tall.w);
      await expectCleanSheet(page, 'turned to 844x390');
      await shot(page, 'rotate--844x390');
      // The very edge of the new button answers.
      let r = await rectOf(page, 'catalog.card.0.cta');
      await press(game, r.x + r.w - 3, r.y + r.h - 3);
      await expect.poll(() => coins(page)).toBe(5000 - masteryCost(0));
      await tap(game, 'catalog.tab.1');
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(async () => (await rectOf(page, 'catalog.card.0.cta')).w).toBe(tall.w);
      await expectCleanSheet(page, 'turned back');
      expect(await drawn(page, 'catalog.card.0.title'), 'the tab is kept').toBe('Sharp Knives');
      await shot(page, 'rotate--390x844');
      r = await rectOf(page, 'catalog.card.0.cta');
      const before = await coins(page);
      await press(game, r.x + 3, r.y + 3);
      await expect.poll(() => coins(page)).toBeLessThan(before);
    });
  });

  test('390x844: a bigger shop, seats, a recipe and a hire survive a reload', async ({
    browser,
  }, info) => {
    await play(browser, info, PHONE, RICH, async (game) => {
      const { page } = game;
      await openShop(game);
      await tap(game, 'catalog.card.0.cta');
      await tap(game, 'catalog.tab.2');
      await tap(game, 'catalog.card.0.cta');
      await expect.poll(() => drawn(page, 'catalog.status')).toBe('New cat hired');
      await tap(game, 'catalog.tab.3');
      await tap(game, 'catalog.card.0.cta');
      await expect.poll(() => drawn(page, 'tier.celebration.body')).toBe('Welcome to Stall!');
      await expect.poll(() => drawn(page, 'catalog.card.0.title')).toBe('Small Shop');
      await shot(page, 'phone--tier-up');
      const paid = await coins(page);
      await page.reload();
      await ready(page);
      await openShop(game);
      expect(await coins(page)).toBe(paid);
      expect(await drawn(page, 'catalog.card.0.body')).toBe('L1');
      await tap(game, 'catalog.tab.2');
      expect(await drawn(page, 'catalog.card.0.title')).toBe('Momo');
      expect(await drawn(page, 'catalog.card.0.body')).toBe('L1');
      await tap(game, 'catalog.tab.3');
      expect(await drawn(page, 'catalog.card.0.title')).toBe('Small Shop');
    });
  });

  test('390x844: a new seat in the same shop gets a cat who is served there', async ({
    browser,
  }, info) => {
    await play(browser, info, PHONE, saveFile(shortOfSeats(20)), async (game) => {
      const { page } = game;
      await openShop(game);
      await tap(game, 'catalog.tab.3');
      await shot(page, 'seat--before');
      await tap(game, 'catalog.card.1.cta');
      await expect.poll(() => drawn(page, 'catalog.status')).toBe('Added +1 seats');
      expect(await coins(page)).toBe(0);
      // Broke now: the card stays, says why, and charges nothing.
      expect(await drawn(page, 'catalog.card.1.note')).toBe('Short 20c');
      await tap(game, 'catalog.card.1.cta');
      expect(await coins(page)).toBe(0);
      await tap(game, 'sheet.close');
      await shot(page, 'seat--after-room');
      await tap(game, 'morning.card.0');
      await waitPhase(page, 'service');
      // Seat index 2 is the one just bought.
      await page.evaluate(() => {
        const h = (window as unknown as Hooks).__nyanV2;
        for (let i = 0; i < 1600 && !h.bridgeState().waitingSeats.includes(2); i++)
          h.bridgeAdvance(250);
      });
      expect((await bridge(page)).waitingSeats).toContain(2);
      await tap(game, 'world.cat.2');
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2.bridgeAdvance(200));
      await shot(page, 'seat--cat-in-new-seat');
      const pot = await rectOf(page, 'counter.pot');
      await page.mouse.move(pot.x + pot.w / 2, pot.y + pot.h / 2);
      await page.mouse.down();
      await page.waitForTimeout(580);
      await page.mouse.up();
      await tap(game, 'counter.basket');
      const tops = (await ids(page)).filter((id) => id.startsWith('counter.top.'));
      for (const id of tops) await tap(game, id);
      // This save serves by hand: send the finished bowl.
      await page.evaluate(() => (window as unknown as Hooks).__nyanV2.bridgeAdvance(200));
      await tap(game, 'counter.serve');
      await page.evaluate(() => {
        for (let i = 0; i < 20; i++) (window as unknown as Hooks).__nyanV2.bridgeAdvance(100);
      });
      const after = await bridge(page);
      expect(after.served).toBeGreaterThan(0);
      expect(after.waitingSeats).not.toContain(2);
    });
  });

  test('360x640 large: the longest welcome stays on the sheet', async ({ browser }, info) => {
    const save = saveFile(wallet(LATE, 98765, 5));
    await play(
      browser,
      info,
      ANDROID,
      save,
      async (game) => {
        const { page } = game;
        await openShop(game);
        await tap(game, 'catalog.tab.3');
        await tap(game, 'catalog.card.0.cta');
        await expect
          .poll(() => drawn(page, 'catalog.status'))
          .toBe('Welcome to Grand Ramen Hall!');
        await expectCleanSheet(page, 'grand hall welcome');
        await shot(page, 'android-large--grand-hall');
      },
      true,
    );
  });

  const CORRUPT = {
    ...wallet(EARLY, 321, 1),
    mastery: { shoyu: 99, miso: -4, tonkotsu: 'x' },
    equipment: { knives: -1, burner: 8, signboard: 1.5 },
    staff: { roster: [null, { id: 1, name: 'Momo', level: 42 }] },
  };
  const everyTab = async (game: Game): Promise<void> => {
    for (let i = 0; i < 4; i++) {
      await tap(game, `catalog.tab.${i}`);
      await expectCleanSheet(game.page, `corrupt tab ${i}`);
    }
    await tap(game, 'sheet.close');
  };

  test('390x844: a damaged stored save opens every tab', async ({ browser }, info) => {
    await play(browser, info, PHONE, saveFile(CORRUPT as unknown as SimState), async (game) => {
      await openShop(game);
      expect(await coins(game.page)).toBe(321);
      await everyTab(game);
    });
  });

  test('1440x900: a damaged import through Settings opens every tab', async ({ browser }, info) => {
    await play(browser, info, LAPTOP, RICH, async (game) => {
      const { page } = game;
      await tap(game, 'title.play');
      await waitPhase(page, 'morning');
      await tap(game, 'hud.gear');
      await tap(game, 'settings.save');
      await page.locator('textarea').fill(JSON.stringify(saveFile(CORRUPT as unknown as SimState)));
      await page.getByRole('button', { name: 'Apply' }).click();
      await expect.poll(() => coins(page)).toBe(321);
      await tap(game, 'settings.close');
      await tap(game, 'morning.catalog');
      await everyTab(game);
      await expect.poll(() => ids(page)).toContain('morning.catalog');
    });
  });
});
