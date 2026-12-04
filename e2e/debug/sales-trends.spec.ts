import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { newPeriod, PERIOD_SECONDS } from '../../src/systems/workshopStats';
import { test } from '../helpers';

test('shows price advice and compares demand with the same model a minute ago', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));

  const state = { ...createState(), goal: 1, total: 35, sold: 20 };
  const load = async (save: typeof state) => {
    await page.evaluate(save => {
      window.__drk!.advanceBot!(0);
      window.__drk!.load(save);
    }, save);
    await page.locator('[data-pop=stock]').click();
    await page.getByRole('button', { name: 'Go to Sales' }).click();
  };

  await load(state);
  const sales = page.locator('.workshop-sales');
  const demandUp = sales.getByRole('img', { name: 'Demand rose compared with one minute ago' });
  const demandDown = sales.getByRole('img', { name: 'Demand fell compared with one minute ago' });
  await expect(sales.getByRole('img', { name: 'Consider raising the price' })).toBeVisible();

  await page.evaluate(() => {
    window.__drk!.act('price:fig:set:250');
    window.__drk!.step(59);
  });
  await expect(demandUp).toHaveCount(0);
  await page.evaluate(() => window.__drk!.step(1));
  await expect(demandUp).toBeVisible();

  await page.evaluate(() => window.__drk!.act('price:fig:set:2000'));
  await expect(demandDown).toBeVisible();

  const period = newPeriod(0);
  period.models.fig = { pieces: 4, revenue: 24, stocked: 18 };
  await load({ ...state, inv: 15, price: 20, finance: [period], financeTime: PERIOD_SECONDS });
  await expect(sales.getByRole('img', { name: 'Consider lowering the price' })).toBeVisible();
  await expect(demandDown).toHaveCount(0);
});

test('filters visible designs and opens Sales for the owned model on the tile', async ({ page }) => {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
  await page.evaluate(save => {
    window.__drk!.advanceBot!(0);
    window.__drk!.load(save);
  }, { ...createState(), goal: 5, total: 25_000, mdls: ['fig', 'miniature'], printers: { resin: 1 }, fleet: { miniature: 1 } });

  const filters = page.getByRole('group', { name: 'Filter models by printer type' });
  const all = filters.getByRole('button', { name: 'All (5)' });
  const resin = filters.getByRole('button', { name: 'Resin (1)' });
  const fdm = filters.getByRole('button', { name: 'FDM (4)' });
  const figurine = page.locator('.mt-head', { hasText: /^Figurine/ });
  const miniature = page.locator('.mt-head', { hasText: 'Tabletop miniature' });
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mt-head', { hasText: 'Keychain' })).toBeDisabled();
  await expect(filters.getByRole('button')).toHaveCount(3);
  const height = (await filters.boundingBox())!.height;

  await fdm.click();
  await expect(miniature).toHaveCount(0);
  await all.click();
  await expect(miniature).toBeVisible();
  await resin.click();
  await expect(figurine).toHaveCount(0);
  expect((await filters.boundingBox())!.height).toBe(height);

  await miniature.click();
  const sales = page.getByRole('dialog', { name: 'Sales: Tabletop miniature' });
  await expect(sales).toBeVisible();
  await expect(sales.getByRole('textbox', { name: 'Price each' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sales).toBeHidden();
  await expect(miniature).toBeFocused();
  await expect(resin).toHaveAttribute('aria-pressed', 'true');

  await miniature.click();
  await sales.click({ position: { x: 2, y: 2 } });
  await expect(sales).toBeHidden();
});
