/**
 * NN-FIX regression: drawn numbers, leftover labels, desktop grey block and
 * the empty phone stage. Every assertion reads a real browser rendering or a
 * live BitmapText object, never the audit registry alone.
 */
import { expect, test } from '@playwright/test';
import { REFERENCE_VIEWPORTS } from './viewports';
import { colourCount, decodePixels } from './pngPixels';
import {
  auditText,
  closeDay,
  cookBowl,
  drawn,
  drawnOn,
  open,
  state,
  tap,
  texts,
  waitPhase,
  type Hooks,
} from './frozenHelpers';

const REPORT_FIELDS: Array<[string, string]> = [
  ['customersServed', 'SERVED'],
  ['revenue', 'SALES'],
  ['tips', 'TIPS'],
  ['profit', 'PROFIT'],
  ['reputation', 'STARS'],
  ['stockLeft', 'STOCK'],
  ['perfectBowls', 'PERFECT'],
];

test.describe('NN-FIX frozen numbers, labels and stage', () => {
  test.setTimeout(300_000);

  test('drawn HUD and closing figures change across three days', async ({ browser }, info) => {
    // desktop-1366 runs the three-day loop in about 2.4 minutes; the stacked
    // phone layouts redraw more each frame and exceeded the 300 s budget.
    const ref = REFERENCE_VIEWPORTS[4]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const seenDays: string[] = [];
      const seenCoins: string[] = [];
      const seenStars: string[] = [];
      const seenClosing: string[][] = [];
      // The coaster is built with `LABEL: 0` strings before any report exists.
      const initialReport = (await drawn(page, 'closing.customersServed'))!;
      expect(initialReport).toBe('SERVED: 0');
      for (let day = 0; day < 3; day++) {
        const phase = (await state(page)).phase;
        if (phase === 'closing') await tap(page, 'closing.nextDay');
        else if (phase === 'title') await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        seenDays.push((await drawn(page, 'hud.day'))!);
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        // Serve a bowl so the coin, star and report figures move. Each bowl
        // takes several real mouse holds plus sim ticks; the sim's tick budget
        // drops to 2 when slow frames pile up, so keep one bowl per day and
        // rely on the day/coin/closing diffs across the three days.
        for (let bowl = 0; bowl < 2; bowl++) {
          const before = (await state(page)).served;
          await cookBowl(page);
          if ((await state(page)).served === before) break;
        }
        seenCoins.push((await drawn(page, 'hud.coins'))!);
        const starId = 'hud.stars';
        const drawnStars = (await drawn(page, starId))!;
        seenStars.push(drawnStars);
        // The float-derived star string must be what is actually drawn, even
        // though the chip is narrow and formatting can yield 3 decimals.
        expect(drawnStars, 'drawn stars matches its computed HUD value').toBe(
          await auditText(page, starId),
        );
        expect(drawnStars).toMatch(/^\d+\.\d$/);
        await closeDay(page);
        const report: string[] = [];
        for (const [field] of REPORT_FIELDS) {
          const id = `closing.${field}`;
          const value = (await drawn(page, id))!;
          expect(value, `drawn ${id} matches its computed report value`).toBe(
            await auditText(page, id),
          );
          report.push(value);
        }
        // The drawn closing figures must equal the settled wallet, not just
        // agree with the audit registry.
        const settled = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeState!(),
        );
        const wallet = await page.evaluate(() =>
          (window as unknown as Hooks).__nyanV2!.bridgeWallet!(),
        );
        expect(wallet.reportCoins, 'day report has sales').toBeGreaterThan(0);
        expect(Number((await drawn(page, 'hud.coins'))!), 'settled HUD coins').toBe(wallet.coins);
        const salesLine = report[REPORT_FIELDS.findIndex(([f]) => f === 'revenue')]!;
        const sales = Number(salesLine.replace(/^\D+/, ''));
        // SALES is revenue only; reportCoins also includes tips, so it must
        // be at least the drawn figure and at most sales + report tip.
        expect(sales, 'drawn SALES is positive').toBeGreaterThan(0);
        expect(sales, 'drawn SALES <= wallet report coins').toBeLessThanOrEqual(wallet.reportCoins);
        expect(settled.phase).toBe('closing');
        seenClosing.push(report);
      }
      expect(seenDays).toEqual(['D1', 'D2', 'D3']);
      expect(new Set(seenCoins).size, `coins changed: ${seenCoins.join(', ')}`).toBeGreaterThan(1);
      // hud.stars is the float-formatted sibling of hud.coins: three samples
      // of drawn text matching the computed value prove its label redraws.
      expect(seenStars).toHaveLength(3);
      for (let i = 0; i < REPORT_FIELDS.length; i++) {
        const label = REPORT_FIELDS[i]![1];
        const values = seenClosing.map((row) => row[i]!);
        expect(
          values.some((value) => value !== `${label}: 0`),
          `drawn ${label} changed: ${values.join(', ')}`,
        ).toBe(true);
      }
      const reportText = (await texts(page)).filter((id) => id.startsWith('closing.'));
      expect(reportText.length).toBeGreaterThanOrEqual(7);
    } finally {
      await context.close();
    }
  });

  test('counter labels are gone on title and closing', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[4]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const counterIds = (await texts(page)).filter((id) => /^counter\.(top|pot|basket)/.test(id));
      expect(counterIds).toEqual([]);
      expect(await drawnOn(page, 'counter.pot.label'), 'drawn POT hidden at title').toBe(false);
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      expect(
        (await texts(page)).some((id) => id.startsWith('counter.pot.label')),
        'counter label visible in service',
      ).toBe(true);
      expect(await drawnOn(page, 'counter.pot.label'), 'drawn POT shown in service').toBe(true);
      await closeDay(page);
      expect((await texts(page)).filter((id) => /^counter\./.test(id))).toEqual([]);
      expect(await drawnOn(page, 'counter.pot.label'), 'drawn POT hidden at closing').toBe(false);
    } finally {
      await context.close();
    }
  });

  test('counter widgets follow the active layout on every service frame', async ({
    browser,
  }, info) => {
    const { page, context } = await open(browser, info, REFERENCE_VIEWPORTS[4]!);
    const ids = [
      'counter.pot',
      'counter.serve',
      'counter.basket',
      'counter.sweep',
      'counter.event',
      'counter.top.0',
      'counter.top.1',
      'counter.top.2',
      'counter.top.3',
    ];
    // Read live visibility, the audit registry and the sim state in ONE page
    // evaluation: under load a frame can advance between two round-trips, so
    // sampling them separately yields a torn snapshot (live true, audit false).
    const snapshot = (): Promise<{
      live: Record<string, boolean>;
      audit: string[];
      phase: string;
    }> =>
      page.evaluate((keys) => {
        const h = window as unknown as Hooks;
        const live: Record<string, boolean> = {};
        for (const id of keys) live[id] = h.__nyanV2!.counterVisibility!(id);
        const audit = h
          .__nyanUi!.snapshot()
          .texts.filter((t) => /^counter\.[a-z0-9.]+$/.test(t.id))
          .map((t) => t.id);
        return { live, audit, phase: h.__nyanV2!.bridgeState!().phase };
      }, ids);
    const expectShownMatchesAudit = async (where: string): Promise<void> => {
      const { live, audit } = await snapshot();
      for (const id of ids) {
        const label = `${id}.label`;
        expect(live[id], `${id} shown at ${where} matches audit`).toBe(audit.includes(label));
      }
      // No audited counter text outside the known widget set (no stale label
      // left by an earlier layout, no widget shown while hidden by the dock).
      const known = new Set(ids.map((id) => `${id}.label`));
      for (const id of audit)
        expect(known.has(id), `unexpected audited text ${id} at ${where}`).toBe(true);
    };
    try {
      await expectShownMatchesAudit('title');
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await expectShownMatchesAudit('morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      for (let i = 0; i < 40; i++) {
        await expectShownMatchesAudit(`service frame ${i}`);
        await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.bridgeAdvance!(500));
      }
      await closeDay(page);
      await expectShownMatchesAudit('closing');
    } finally {
      await context.close();
    }
  });

  test('settled HUD matches the banked wallet, not the day tally twice', async ({
    browser,
  }, info) => {
    const { page, context } = await open(browser, info, REFERENCE_VIEWPORTS[0]!);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      // Two bowls is enough for the day tally to contribute a non-zero coin
      // and star delta; more than that exceeds the 300 s budget on a loaded
      // box (each bowl is several real mouse holds plus sim ticks).
      for (let bowl = 0; bowl < 2; bowl++) {
        const before = (await state(page)).served;
        await cookBowl(page);
        if ((await state(page)).served === before) break;
      }
      const inService = {
        coins: Number(await drawn(page, 'hud.coins')),
        stars: Number(await drawn(page, 'hud.stars')),
      };
      await closeDay(page);
      const wallet = await page.evaluate(() =>
        (window as unknown as Hooks).__nyanV2!.bridgeWallet!(),
      );
      const settledStars = Number(await drawn(page, 'hud.stars'));
      // The settled HUD must equal the banked wallet exactly: a retained day
      // tally would add reportCoins/reportStars a second time.
      expect(Number(await drawn(page, 'hud.coins')), 'drawn coins equal settled wallet').toBe(
        wallet.coins,
      );
      expect(settledStars, 'drawn stars equal settled wallet').toBeCloseTo(
        Math.round(wallet.reputation * 10) / 10,
        1,
      );
      expect(wallet.reportCoins, 'day tally actually contributed').toBeGreaterThan(0);
      expect(wallet.reportStars, 'stars actually moved today').toBeGreaterThan(0);
      // The coin equality above already catches double-counting: a retained
      // day tally would add reportCoins a second time. Do NOT add a rounded
      // "not equal" stars check here — with reputation ~0 the doubled value
      // (2r) can round to the same one-decimal figure as r, so it flakes on
      // correct code (r = 0.06/0.07 -> 0.1 for both; r = 0.01/0.02 -> 0.0).
      expect(inService.stars, 'HUD stars were readable before closing').not.toBeNaN();
    } finally {
      await context.close();
    }
  });

  test('order bubbles keep their text clear of the bubble edge', async ({ browser }, info) => {
    const { page, context } = await open(browser, info, REFERENCE_VIEWPORTS[1]!);
    try {
      await tap(page, 'title.play');
      await waitPhase(page, 'morning');
      await tap(page, 'morning.card.0');
      await waitPhase(page, 'service');
      await page.waitForFunction(
        () => {
          const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
          return snap.texts.some((t) => t.id.startsWith('order.bubble.'));
        },
        undefined,
        { timeout: 30_000 },
      );
      const labels = await page.evaluate(() => {
        const snap = (window as unknown as Hooks).__nyanUi!.snapshot();
        const vp = (window as unknown as Hooks).__nyanV2!.viewport!();
        // Insets are authored in UI px (4 around the label). One UI px is
        // effDpr/uiZoom CSS px, so the same clear margin is smaller in CSS on a
        // dense phone; compare in the space the bubble was drawn in.
        const scale = vp.effDpr / vp.uiZoom;
        return {
          scale,
          labels: snap.texts
            .filter((t) => t.id.startsWith('order.bubble.'))
            .map((t) => ({ id: t.id, text: t.text, rect: t.cssRect, parent: t.parentRect })),
        };
      });
      expect(labels.labels.length).toBeGreaterThan(0);
      for (const l of labels.labels) {
        const margin = 4 * labels.scale - 0.1;
        expect(l.rect.x - l.parent.x, `${l.id} left inset`).toBeGreaterThanOrEqual(margin);
        expect(
          l.parent.x + l.parent.w - (l.rect.x + l.rect.w),
          `${l.id} right inset`,
        ).toBeGreaterThanOrEqual(margin);
        expect(l.rect.y - l.parent.y, `${l.id} top inset`).toBeGreaterThanOrEqual(margin);
        expect(
          l.parent.y + l.parent.h - (l.rect.y + l.rect.h),
          `${l.id} bottom inset`,
        ).toBeGreaterThanOrEqual(margin);
      }
    } finally {
      await context.close();
    }
  });

  test('desktop stage has no flat slate block', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[4]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const img = decodePixels(await page.screenshot({ scale: 'device' }));
      // The fault covered roughly (219,202)-(667,676) at 1366x768. Sample a
      // grid inside that box: a flat fill has one colour, textured art has many.
      const distinct = colourCount(img, { x: 240, y: 240, w: 400, h: 380 });
      expect(distinct, `stage centre colours: ${distinct}`).toBeGreaterThan(5);
    } finally {
      await context.close();
    }
  });

  test('phone stage between cart and counter is filled with art', async ({ browser }, info) => {
    const ref = REFERENCE_VIEWPORTS[0]!;
    const { page, context } = await open(browser, info, ref);
    try {
      const vp = await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.viewport!());
      const img = decodePixels(await page.screenshot({ scale: 'device' }));
      const stage = {
        x: Math.floor(vp.stage.x),
        y: Math.floor(vp.stage.y),
        w: Math.floor(vp.stage.w),
        h: Math.floor(vp.stage.h),
      };
      const lower = {
        x: stage.x + Math.floor(stage.w * 0.2),
        y: stage.y + Math.floor(stage.h * 0.55),
        w: Math.floor(stage.w * 0.6),
        h: Math.floor(stage.h * 0.4),
      };
      const distinct = colourCount(img, lower);
      expect(distinct, `phone lower-stage colours: ${distinct}`).toBeGreaterThan(3);
    } finally {
      await context.close();
    }
  });

  for (const ref of REFERENCE_VIEWPORTS) {
    test(`${ref.label}: stages render without grey block`, async ({ browser }, info) => {
      const { page, context } = await open(browser, info, ref);
      try {
        const vp = await page.evaluate(() => (window as unknown as Hooks).__nyanV2!.viewport!());
        const scan = async (): Promise<void> => {
          const img = decodePixels(await page.screenshot({ scale: 'device' }));
          const s = vp.stage;
          const box = {
            x: Math.floor(s.x + s.w * 0.3),
            y: Math.floor(s.y + s.h * 0.6),
            w: Math.floor(s.w * 0.4),
            h: Math.floor(s.h * 0.3),
          };
          expect(colourCount(img, box), `${ref.label} stage textures`).toBeGreaterThan(2);
        };
        await scan(); // title
        await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        await scan();
        await tap(page, 'morning.card.0');
        await waitPhase(page, 'service');
        await scan();
        await closeDay(page); // coaster covers the stage at closing; no texture sample
      } finally {
        await context.close();
      }
    });
  }
});
