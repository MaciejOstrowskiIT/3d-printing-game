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

  const goal = menu.getByLabel('Goal');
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
