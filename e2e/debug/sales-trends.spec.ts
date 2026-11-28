import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { newPeriod, PERIOD_SECONDS } from '../../src/systems/workshopStats';
import { test } from '../helpers';

test('shows price advice and compares demand with the same model a minute ago', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));

  const state = { ...createState(), goal: 1, total: 35, sold: 20 };
  const load = async (save: typeof state) => {
    await page.evaluate(save => {
      window.__drk!.advanceBot!(0);
      window.__drk!.load(save);
    }, save);
    if (isMobile) await page.locator('.dock').getByRole('button', { name: 'Sales', exact: true }).click();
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
