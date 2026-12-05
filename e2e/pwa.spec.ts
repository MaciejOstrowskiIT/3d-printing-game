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

test('Pages displays a styled reload button when an update is waiting', async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    const workers = new EventTarget();
    const registration = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', {
      value: Object.assign(workers, {
        controller: {},
        register: async () => Object.assign(registration, {
          update: async () => {},
          waiting: {
            postMessage: (message: string) => { document.documentElement.dataset.workerMessage = message; },
          },
        }),
      }),
    });
  });
  await page.goto('/');
  const banner = page.locator('.pages-update');
  const reload = banner.getByRole('button', { name: 'New version – reload' });
  await expect(reload).toBeVisible();
  await expect(reload).toHaveCSS('min-height', '44px');
  await expect(banner).toHaveCSS('position', 'fixed');
  await expect(banner).toHaveCSS('bottom', isMobile ? '94px' : '16px');
  await reload.click();
  await expect(page.locator('html')).toHaveAttribute('data-worker-message', 'activate-update');
});
