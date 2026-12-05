import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { test } from '../helpers';

test('Workshop cards keep their first-appearance defaults and remember player choices', async ({ page }) => {
  const initial = { ...createState(), goal: 12, total: 750, farmOn: true, farm: 1, panels: 2, zl: 0 };
  const load = async (save: typeof initial) => {
    await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
    await page.evaluate(state => {
      window.__drk!.advanceBot!(0);
      window.__drk!.load(state);
    }, save);
  };
  await page.goto('/#debug');
  await load(initial);

  const power = page.locator('.workshop-tools [data-note-destination="power"]');
  const toggle = power.getByRole('button', { name: /^Power\b/ });
  const body = power.locator('#fold-energy');
  await expect(toggle).toHaveAttribute('aria-controls', 'fold-energy');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAccessibleName(/Panels: 2 · 100% power/);
  await expect(body).toBeHidden();
  const height = (await toggle.boundingBox())!.height;

  await load({ ...initial, farm: 20 });
  await expect(toggle).toHaveAccessibleName(/Panels: 2 · (?!100)\d+% power/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect((await toggle.boundingBox())!.height).toBe(height);

  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(body).toBeVisible();
  await page.reload();
  await load(initial);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
