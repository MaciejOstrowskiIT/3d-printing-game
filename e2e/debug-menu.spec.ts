import { expect } from '@playwright/test';
import { test } from './helpers';

test('the ALPHA badge opens the debug menu only with ?debug, and nothing is saved', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.alpha-badge')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ALPHA' })).toHaveCount(0);

  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'ALPHA' }).click();
  const menu = page.getByRole('dialog', { name: 'Debug' });
  await expect(menu).toBeVisible();

  const goal = menu.getByLabel('Goal', { exact: true });
  await goal.selectOption({ index: 6 });
  await menu.getByRole('button', { name: 'Jump' }).click();
  await expect(menu.getByText('Now: goal 6.')).toBeVisible();
  await menu.getByRole('button', { name: '+1M zł' }).click();
  await menu.getByRole('button', { name: '+1 h' }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // The session never wrote a save: the title offers a new game, not a continue.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('staging keeps its title and badge while offering the debug menu', async ({ page }) => {
  // The preview server has no /staging/ folder; the real deploy puts the same files there.
  await page.route('**/staging/assets/**', route => route.continue({ url: route.request().url().replace('/staging/assets/', '/assets/') }));
  await page.goto('/staging/?debug');
  await expect(page).toHaveTitle(/^STAGING · /);
  await expect(page.locator('.staging-tag')).toHaveText('STAGING');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const badge = page.getByRole('button', { name: 'STAGING' });
  await expect(badge).toHaveCSS('pointer-events', 'auto');
  await badge.click();
  await expect(page.getByRole('dialog', { name: 'Debug' })).toBeVisible();
});

test('debug menu v2 sections render, the QA overlay adds no layout shift and lets clicks through', async ({ page }) => {
  await page.goto('/?debug');
  await page.evaluate(() => {
    const w = window as typeof window & { __shifts?: number };
    w.__shifts = 0;
    new PerformanceObserver(list => { for (const e of list.getEntries()) w.__shifts! += (e as PerformanceEntry & { value: number }).value; })
      .observe({ type: 'layout-shift', buffered: false });
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'ALPHA' }).click();
  const menu = page.getByRole('dialog', { name: 'Debug' });
  for (const section of ['Presets', 'Triggers', 'Time', 'State inspector', 'Unlocks', 'QA tools']) {
    await expect(menu.locator(`section[aria-label="${section}"]`)).toHaveCount(1);
  }

  // A change from the menu lands in the debug log.
  await menu.getByRole('button', { name: '+1M zł' }).click();
  await expect(menu.locator('.debug-qa-log li').first()).toContainText('+1M zł');

  await menu.getByLabel('Show QA overlay').check();
  await page.keyboard.press('Escape');
  const overlay = page.getByRole('status', { name: 'QA overlay' });
  await expect(overlay).toContainText('FPS');
  await expect(overlay).toHaveCSS('position', 'fixed');
  await expect(overlay).toHaveCSS('pointer-events', 'none');
  const before = await page.evaluate(() => (window as typeof window & { __shifts?: number }).__shifts ?? 0);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => (window as typeof window & { __shifts?: number }).__shifts ?? 0)).toBe(before);
});
