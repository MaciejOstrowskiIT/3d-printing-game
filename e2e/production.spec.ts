import { expect } from '@playwright/test';
import { expectHealthy, test } from './helpers';

test('excludes the debug hook from the release build', async ({ page }) => {
  const response = await page.goto('/#debug');
  expect(await response?.text()).not.toContain('__drk');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__drk)).toBeUndefined();
});

test('enforces the Pages CSP with no violations through boot, language switch, play and the service worker', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { cspViolations: string[] }).cspViolations = seen;
    document.addEventListener('securitypolicyviolation', e => seen.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  const response = await page.goto('/');
  const html = await response!.text();
  // The policy comes before every script, style and link, so it covers all of them.
  const meta = html.indexOf('<meta http-equiv="Content-Security-Policy"');
  expect(meta).toBeGreaterThan(-1);
  expect(meta).toBeLessThan(html.search(/<script|<style|<link/));

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Polski' }).click();
  await page.getByRole('dialog', { name: 'Ustawienia' }).getByRole('button', { name: 'English' }).click();
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.reload();
  await expect(page.locator('#app button').first()).toBeVisible();

  expect(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations)).toEqual([]);
  // Chromium also logs each violation as a console error, which expectHealthy collects.
  await expectHealthy(page);
});
