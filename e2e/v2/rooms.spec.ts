/**
 * NN-G4.1 five shops in the live world: framing on every reference screen, the
 * phone camera, taps after a pan, preview isolation and moving to another shop.
 * Captures <viewport>--v2-grand-hall.png and shops/<size>--<tier>.png.
 */
import path from 'node:path';
import { createSimState, defaultItems, type ShopTierId } from '@nyan-noodle/sim';
import { expect, test, type Page } from '@playwright/test';
import {
  ROOM,
  TIERS,
  advanceTo,
  boot,
  catMiddle,
  coins,
  commands,
  expectCatTargets,
  frame,
  openRoom,
  stageCss,
  startDay,
  tap,
  textOf,
  toCss,
  waitPhase,
} from './roomHelpers';
import { REFERENCE_VIEWPORTS, type RefViewport } from './viewports';

const KEY = 'nyan-noodle/save-v2';
const TIER_LABEL: Readonly<Record<ShopTierId, string>> = {
  cart: 'Cart',
  stall: 'Stall',
  'small-shop': 'Shop',
  'ramen-bar': 'Bar',
  'grand-hall': 'Hall',
};
const ref = (label: string): RefViewport => REFERENCE_VIEWPORTS.find((r) => r.label === label)!;
/** A small phone: every shop from the Small Shop up is bigger than its stage. */
const SMALL_PHONE: RefViewport = {
  label: 'phone-small',
  viewport: { width: 320, height: 568 },
  deviceScaleFactor: 2,
  hasTouch: true,
};
const saveFile = (tierId: ShopTierId, day: number, fishCoins: number): string => {
  const state = createSimState(9, tierId);
  return JSON.stringify({
    format: 'nyan-noodle-save-v2',
    v2Version: 1,
    savedAt: '2026-01-02T00:00:00.000Z',
    ftueDone: true,
    pace: '1x',
    manualServe: false,
    state: {
      ...state,
      clock: { ...state.clock, day },
      economy: { ...state.economy, fishCoins },
    },
  });
};

/** The whole room is on stage, or (if it cannot fit) the view never leaves the room. */
async function expectFramed(page: Page, tier: ShopTierId, what: string): Promise<void> {
  const f = await frame(page);
  const stage = stageCss(f);
  const from = toCss(f, { x: 0, y: 0 });
  const to = toCss(f, { x: ROOM[tier].w, y: ROOM[tier].h });
  const px = 1 / f.vp.effDpr + 0.01;
  const fits = ROOM[tier].w * f.zoom <= f.vp.stage.w && ROOM[tier].h * f.zoom <= f.vp.stage.h;
  if (fits) {
    expect(from.x, what).toBeGreaterThanOrEqual(stage.x - px);
    expect(from.y, what).toBeGreaterThanOrEqual(stage.y - px);
    expect(to.x, what).toBeLessThanOrEqual(stage.x + stage.w + px);
    expect(to.y, what).toBeLessThanOrEqual(stage.y + stage.h + px);
    return;
  }
  expect(from.x, `${what}: no void on the left`).toBeLessThanOrEqual(stage.x + px);
  expect(from.y, `${what}: no void on top`).toBeLessThanOrEqual(stage.y + px);
  if (ROOM[tier].w * f.zoom >= f.vp.stage.w)
    expect(to.x, `${what}: no void on the right`).toBeGreaterThanOrEqual(stage.x + stage.w - px);
}

test.describe('five shop rooms', () => {
  test.setTimeout(120_000);

  for (const view of REFERENCE_VIEWPORTS) {
    test(`grand hall frames and serves on ${view.label}`, async ({ browser }, info) => {
      const { page, context, errors } = await openRoom(
        browser,
        info,
        view,
        'room=grand-hall&seed=42',
      );
      try {
        await expectFramed(page, 'grand-hall', `${view.label} title`);
        await startDay(page);
        await advanceTo(page, 190);
        await expect.poll(async () => (await frame(page)).state.waitingCats).toBeGreaterThan(1);
        await page.waitForTimeout(400); // let the camera arrive
        await expectFramed(page, 'grand-hall', view.label);
        const seats = expectCatTargets(await frame(page), 'grand-hall', view.label);
        expect(seats.length).toBeGreaterThan(1);
        expect(await textOf(page, 'hud.status')).toBe('Hall');
        await page.screenshot({
          path: path.join('test-results', `${view.label}--v2-grand-hall.png`),
        });
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  for (const label of ['desktop-1366', 'desktop-2560', 'phone-portrait']) {
    test(`every shop plays a day on ${label}`, async ({ browser }, info) => {
      const { page, context, errors } = await openRoom(
        browser,
        info,
        ref(label),
        'room=cart&seed=42',
      );
      try {
        for (const tier of TIERS) {
          await boot(page, `room=${tier}&seed=42`);
          await startDay(page);
          await advanceTo(page, 206); // two cats wait at the Cart, three elsewhere
          await page.waitForTimeout(400);
          await expectFramed(page, tier, `${label} ${tier}`);
          const f = await frame(page);
          const seats = expectCatTargets(f, tier, `${label} ${tier}`);
          expect(f.state.waitingCats, `${label} ${tier}`).toBe(tier === 'cart' ? 2 : 3);
          const waiting = f.state.waitingSeats;
          expect(waiting, `${label} ${tier}: they all sit`).toHaveLength(f.state.waitingCats);
          expect(seats, `${label} ${tier}: every waiting cat shows its order`).toEqual(waiting);
          expect(await textOf(page, 'hud.status')).toBe(TIER_LABEL[tier]);
          await page.screenshot({
            path: path.join('test-results', 'shops', `${label}--${tier}.png`),
          });
          await advanceTo(page, 1300);
          await waitPhase(page, 'closing');
        }
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  test('the phone camera follows the order in focus and taps still land', async ({
    browser,
  }, info) => {
    const tier = 'grand-hall';
    const { page, context } = await openRoom(browser, info, SMALL_PHONE, `room=${tier}&seed=42`);
    try {
      await startDay(page);
      // Nobody has ordered yet: the camera rests on the stoves.
      const rest = await frame(page);
      expect(rest.state.waitingCats).toBe(0);
      const stage = stageCss(rest);
      for (const s of defaultItems(tier).filter((i) => i.kind === 'stove')) {
        const at = toCss(rest, { x: 32 + s.x * 32 + 16, y: 32 + s.y * 32 + 16 });
        expect(at.x).toBeGreaterThan(stage.x);
        expect(at.x).toBeLessThan(stage.x + stage.w);
        expect(at.y).toBeGreaterThan(stage.y);
        expect(at.y).toBeLessThan(stage.y + stage.h);
      }
      await advanceTo(page, 185); // cats 1-3 wait on seats 0-2; cat 1 is in focus
      const lower = catMiddle(tier, 0).y - rest.vp.stage.h / rest.zoom / 2;
      await expect
        .poll(async () => Math.abs((await frame(page)).scroll.y - lower), {
          message: 'pans down from the stoves to the stools',
        })
        .toBeLessThan(1);
      expect(lower).toBeGreaterThan(rest.scroll.y + 5);
      expect(expectCatTargets(await frame(page), tier, 'after the first pan')).toContain(2);

      for (const seat of [2, 1]) {
        const before = (await commands(page)).length;
        await tap(page, `world.cat.${seat}`);
        const own = async () =>
          (await commands(page)).slice(before).find((c) => c.cmd.cat === seat + 1)?.cmd.t;
        await expect
          .poll(own, { message: `the tap reaches the cat on seat ${seat}` })
          .toBe('focus');
        // The view settles with that cat in the middle, as far as the walls allow.
        const f0 = await frame(page);
        const viewW = f0.vp.stage.w / f0.zoom;
        const want = Math.max(0, 32 + seat * 2 * 32 + 16 - viewW / 2);
        await expect
          .poll(async () => Math.abs((await frame(page)).scroll.x - want), {
            message: `the camera glides to seat ${seat}`,
          })
          .toBeLessThan(1);
        const f = await frame(page);
        expect(expectCatTargets(f, tier, `after the pan to seat ${seat}`)).toContain(seat);
      }
      await page.screenshot({ path: path.join('test-results', 'phone-small--v2-follow.png') });
    } finally {
      await context.close();
    }
  });

  test('preview neither loads nor overwrites a real save', async ({ browser }, info) => {
    const { page, context } = await openRoom(browser, info, ref('phone-portrait'), 'seed=1');
    const stored = () =>
      page.evaluate(async (key) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('nyan-noodle', 1);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const idb = await new Promise<unknown>((resolve, reject) => {
          const req = db.transaction('kv').objectStore('kv').get(key);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        db.close();
        return { idb, ls: localStorage.getItem(key) };
      }, KEY);
    const changePace = async (): Promise<void> => {
      await tap(page, 'hud.gear');
      await tap(page, 'settings.pace');
      await tap(page, 'settings.close');
    };
    try {
      const save = saveFile('cart', 5, 777);
      await page.evaluate(
        async ({ key, value }) => {
          localStorage.setItem(key, value);
          await new Promise<void>((resolve, reject) => {
            const req = indexedDB.open('nyan-noodle', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('kv');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const tx = req.result.transaction('kv', 'readwrite');
              tx.objectStore('kv').put(value, key);
              tx.oncomplete = () => (req.result.close(), resolve());
              tx.onerror = () => reject(tx.error);
            };
          });
        },
        { key: KEY, value: save },
      );
      expect(await stored()).toEqual({ idb: save, ls: save });

      // The preview starts its own shop, plays, changes a setting and settles a day.
      await boot(page, 'room=grand-hall&seed=42');
      expect((await frame(page)).state.day).toBe(1);
      expect(await coins(page)).not.toBe(777);
      await startDay(page);
      await changePace();
      await advanceTo(page, 1300);
      await waitPhase(page, 'closing');
      await page.waitForTimeout(500);
      expect(await stored()).toEqual({ idb: save, ls: save });

      // Control: without ?room= the same save loads, and the same steps do write.
      await boot(page, 'seed=42');
      expect((await frame(page)).state.day).toBe(5);
      expect(await coins(page)).toBe(777);
      await changePace();
      await expect.poll(async () => (await stored()).ls).not.toBe(save);
      await expect.poll(async () => (await stored()).idb).not.toBe(save);
    } finally {
      await context.close();
    }
  });

  for (const label of ['phone-portrait', 'desktop-1366']) {
    test(`importing a bigger shop during service on ${label}`, async ({ browser }, info) => {
      const { page, context, errors } = await openRoom(browser, info, ref(label), 'seed=42');
      const importSave = async (json: string): Promise<void> => {
        await tap(page, 'hud.gear');
        await tap(page, 'settings.save');
        await page.locator('textarea').fill(json);
        await page.getByRole('button', { name: 'Apply' }).click();
      };
      const sheetOpen = async (): Promise<boolean> =>
        (await frame(page)).targets.some((t) => t.id.startsWith('settings.'));
      const welcome = () => textOf(page, 'tier.celebration.body');
      // The banner stays 2.5 s, less than a poll can take on a busy machine, so
      // the page itself writes down every banner it shows.
      type Diary = { __banners: string[]; __nyanUi: { snapshot: () => { texts: Text[] } } };
      type Text = { id: string; text: string };
      const watchBanners = () =>
        page.evaluate(() => {
          const w = window as unknown as Diary;
          w.__banners = [];
          setInterval(() => {
            for (const { id, text } of w.__nyanUi.snapshot().texts)
              if (id === 'tier.celebration.body' && !w.__banners.includes(text))
                w.__banners.push(text);
          }, 50);
        });
      const banners = () => page.evaluate(() => (window as unknown as Diary).__banners);
      try {
        await watchBanners();
        await startDay(page);
        await advanceTo(page, 60);
        await importSave(saveFile('grand-hall', 21, 900));
        // Straight to the morning of the new shop, with no sheet left in the way.
        await waitPhase(page, 'morning');
        await expect.poll(sheetOpen).toBe(false);
        await expect.poll(banners).toEqual(['Welcome to Grand Ramen Hall!']);
        await page.screenshot({
          path: path.join('test-results', 'shops', `${label}--welcome.png`),
        });
        expect((await frame(page)).state.day).toBe(21);
        expect(await textOf(page, 'hud.status')).toBe('Hall');
        await expect.poll(welcome, { message: 'the banner leaves by itself' }).toBeUndefined();
        expect((await frame(page)).state.phase, 'the player picks the special').toBe('morning');

        // The new day runs in the new shop, unpaused.
        await startDay(page);
        await expect
          .poll(async () => (await frame(page)).state.tick, { timeout: 20_000 })
          .toBeGreaterThan(3);
        await advanceTo(page, 190);
        await page.waitForTimeout(400);
        const seats = expectCatTargets(await frame(page), 'grand-hall', label);
        expect(seats.length).toBeGreaterThan(1);

        // A smaller shop is no party, and a reload finds it as a normal save.
        await importSave(saveFile('stall', 8, 50));
        await waitPhase(page, 'morning');
        expect(await textOf(page, 'hud.status')).toBe('Stall');
        await page.waitForTimeout(500);
        expect(await banners()).toHaveLength(1);
        await boot(page, 'seed=42');
        expect((await frame(page)).state.day).toBe(8);
        expect(await textOf(page, 'hud.status')).toBe('Stall');
        expect(await welcome()).toBeUndefined();
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  test('phone portrait shows four waiting orders in the Grand Hall', async ({ browser }, info) => {
    const view = ref('phone-portrait');
    const { page, context, errors } = await openRoom(
      browser,
      info,
      view,
      'room=grand-hall&seed=42',
    );
    try {
      // Morning copy must stay on screen even with the widest special.
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join('test-results', 'phone-portrait--v2-morning.png') });
      expect((await frame(page)).texts.filter((t) => t.id.endsWith('.tag')).length).toBeGreaterThan(
        0,
      );
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      await advanceTo(page, 264);
      await expect
        .poll(async () => (await frame(page)).state.waitingCats, { timeout: 20_000 })
        .toBeGreaterThanOrEqual(4);
      await page.waitForTimeout(500);
      const f = await frame(page);
      const bubbles = f.texts.filter((t) => t.id.startsWith('order.bubble.'));
      expect(bubbles.length, 'one visible bubble per waiting cat').toBe(4);
      const seats = expectCatTargets(f, 'grand-hall', view.label);
      expect(seats.length, 'four waiting cats on their own targets').toBe(4);
      // Four 44 CSS px targets need a little more room than the fit zoom has on a phone.
      expect(f.zoom, 'the view widened to fit four tap boxes').toBeGreaterThan(2);
      await page.screenshot({
        path: path.join('test-results', 'phone-portrait--v2-grand-hall-four.png'),
      });
      // Every waiting cat must actually be reachable, not merely drawn. The
      // bridge records a command only when a tap reaches a registered target.
      const commandCount = () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __nyanV2: { bridgeCommands: () => unknown[] };
              }
            ).__nyanV2.bridgeCommands().length,
        );
      for (const seat of seats) {
        const before = await commandCount();
        expect((await frame(page)).targets.some((t) => t.id === `world.cat.${seat}`)).toBe(true);
        await tap(page, `world.cat.${seat}`);
        await expect.poll(commandCount, `${seat}: tap reached its cat`).toBeGreaterThan(before);
        await expect
          .poll(async () =>
            (await frame(page)).texts.some((t) => t.id === `order.bubble.${seat}.label`),
          )
          .toBe(true);
      }
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
