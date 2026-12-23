import { expect, test } from '@playwright/test';

// The whole picture, compared with e2e/__screenshots__/torch-room.png. After an intended change to
// the look, run `make e2e-update` and give the reason in the pull request.
test('draws the torch-lit room as before', async ({ page }) => {
  await page.goto('/?width=640&height=360&paused=1&seed=1');
  await page.waitForFunction(() => window.__mastema !== undefined);
  await page.evaluate(async () => {
    const hook = window.__mastema;
    if (!hook) throw new Error('The debug hook is missing');
    await hook.ready;
    await hook.frame(120);
  });

  await expect(page.locator('canvas')).toHaveScreenshot('torch-room.png', {
    // The default of 0.2 forgives a torch twice as bright, for the picture is nearly all dark.
    threshold: 0.02,
    maxDiffPixelRatio: 0.01,
  });
});
