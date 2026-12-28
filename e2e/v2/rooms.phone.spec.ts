/** Phone-sized morning copy: no text may leave the screen. */
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { frame, openRoom, tap, waitPhase } from './roomHelpers';
import type { RefViewport } from './viewports';

test.describe('phone morning copy stays on screen', () => {
  const MORNING_PHONES: readonly RefViewport[] = [
    {
      label: 'phone-360x740',
      viewport: { width: 360, height: 740 },
      deviceScaleFactor: 3,
      hasTouch: true,
    },
    {
      label: 'phone-430x932',
      viewport: { width: 430, height: 932 },
      deviceScaleFactor: 3,
      hasTouch: true,
    },
  ];

  for (const view of MORNING_PHONES) {
    test(`morning copy stays on the screen at ${view.label}`, async ({ browser }, info) => {
      const { page, context, errors } = await openRoom(browser, info, view, 'seed=42');
      try {
        await tap(page, 'title.play');
        await waitPhase(page, 'morning');
        await page.waitForTimeout(400);
        const f = await frame(page);
        const screen = page.viewportSize()!;
        for (const t of f.texts) {
          const r = t.cssRect;
          expect(r.x, `${view.label} ${t.id} left`).toBeGreaterThanOrEqual(0);
          expect(r.y, `${view.label} ${t.id} top`).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w, `${view.label} ${t.id} right`).toBeLessThanOrEqual(screen.width + 0.5);
          expect(r.y + r.h, `${view.label} ${t.id} bottom`).toBeLessThanOrEqual(
            screen.height + 0.5,
          );
        }
        await page.screenshot({ path: path.join('test-results', `${view.label}--v2-morning.png`) });
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
});
