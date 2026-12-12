import { test, expect } from '@playwright/test';
test('loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /buy printer/i })).toBeVisible();
});
