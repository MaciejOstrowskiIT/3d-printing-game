import { expect, test } from '@playwright/test';

test('Pages app has an installable manifest and starts a game with the network off', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);
  await cdp.detach();

  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const dock = page.locator('.dock');
  const print = dock.getByRole('button', { name: 'Print by hand', exact: true });
  await print.click();
  await expect(page.locator('.count .num')).toHaveText(/^[1-9]\d*$/);
  const bounds = await dock.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(667);
});
