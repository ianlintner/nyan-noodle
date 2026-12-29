/** The last file of the run (files run in the order of their names). GitHub runs all browser tests in
 * one browser, so a page that a test leaves open keeps its game running beside every later test.
 * Seven of them once made the second half of the run twice as slow. */
import { expect, test } from '@playwright/test';

// A second try gets a fresh browser, in which nothing is left over: it would always pass.
test.describe.configure({ retries: 0 });

test('no test has left a page open', ({ browser }) => {
  const open = browser.contexts().map((context) =>
    context
      .pages()
      .map((page) => `${page.url()} at ${JSON.stringify(page.viewportSize())}`)
      .join(', '),
  );
  expect(open, 'close the context in a finally, or use the page that the test is given').toEqual(
    [],
  );
});
