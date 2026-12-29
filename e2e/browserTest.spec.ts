import { test } from './browserTest';

// These have to fail. If one of them passes, browserTest.ts no longer sees what a test leaves open.
// The list of results shows them with a cross all the same, but counts them as passed.
test.fail('a test that leaves a page open fails', async ({ browser }) => {
  await browser.newPage();
});

test.fail('a test that leaves an empty context open fails', async ({ browser }) => {
  await browser.newContext();
});
