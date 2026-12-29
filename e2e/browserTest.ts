/**
 * `test` for every browser test. All tests of a run share one browser, so a page that one of them
 * leaves open keeps its game running beside every later test. Seven such pages once made half of a
 * run twice as slow. So nothing may be open after a test: what is left is closed, and the test fails.
 */
import { expect, test as base } from '@playwright/test';

export * from '@playwright/test';

export const test = base.extend<{ leavesNothingOpen: void }>({
  leavesNothingOpen: [
    async ({ browser }, use, testInfo) => {
      await use(); // the test itself; the page it was given is closed again after this
      const left = browser.contexts();
      const names = left.map(
        (context) =>
          context
            .pages()
            .map((page) => page.url())
            .join(' and ') || 'no page in it',
      );
      for (const context of left) await context.close();
      if (testInfo.errors.length > 0) return; // it has failed already, for a reason of its own
      expect(names, 'left open: close it in a finally, or use the page the test is given').toEqual(
        [],
      );
    },
    { auto: true },
  ],
});
