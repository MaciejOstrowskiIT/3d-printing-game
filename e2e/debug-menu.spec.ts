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
