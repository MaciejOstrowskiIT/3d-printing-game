import { expect } from '@playwright/test';
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

test('a filament toast and its inbox entry open the buy controls', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#debug');
  await loadStage(page, 'garage');
  await expect(page.locator('[data-pop="fil"]')).toBeVisible();
  await page.evaluate(() => {
    const debug = window.__drk!;
    debug.load({ ...debug.state(), fil: 0, auto: 0 });
  });

  const toast = page.locator('.note-toast', { hasText: 'Ran out' });
  const panel = page.locator('.hud-pop.pop-fil');
  const buy = panel.getByRole('group', { name: 'Buy filament' }).getByRole('button').first();
  if (isMobile) await toast.tap();
  else await toast.click();
  await expect(panel).toBeVisible();
  await expect(buy).toBeFocused();
  await expect(toast).toHaveCount(0);

  if (isMobile) {
    await expect(panel).toHaveCSS('position', 'fixed');
    const panelBottom = await panel.evaluate(el => el.getBoundingClientRect().bottom);
    const dockTop = await page.locator('.dock').evaluate(el => el.getBoundingClientRect().top);
    expect(panelBottom).toBeLessThanOrEqual(dockTop);
    await buy.tap();
  } else {
    await buy.click();
  }
  await expect.poll(() => page.evaluate(() => window.__drk!.state().fil)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');

  const bell = page.locator('[data-pop="notif"]');
  if (isMobile) await bell.tap();
  else await bell.click();
  const inbox = page.locator('.hud-pop.pop-notif');
  const entry = inbox.getByRole('button', { name: 'Open Filament' });
  await expect(entry).toHaveText(/Ran out/);
  if (isMobile) await entry.tap();
  else await entry.click();
  await expect(inbox).toHaveCount(0);
  await expect(buy).toBeFocused();
  await expectHealthy(page);
});
