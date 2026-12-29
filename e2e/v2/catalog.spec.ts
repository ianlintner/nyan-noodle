/** NN-G4.4 catalogue on every checked screen, normal and large UI, early and late game. */
import { expect, test } from '../browserTest';
import {
  CHECKED,
  EARLY,
  LATE,
  OTHER_REFERENCE,
  drawn,
  expectCleanSheet,
  expectTray,
  finishDay,
  ids,
  play,
  saveFile,
  shot,
  tap,
  waitPhase,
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
