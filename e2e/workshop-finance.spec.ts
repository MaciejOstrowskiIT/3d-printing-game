import { expect } from '@playwright/test';
import { createState } from '../src/core/state';
import { bookCash, PERIOD_SECONDS } from '../src/systems/workshopStats';
import { expectHealthy, openFundsPanel, test } from './helpers';

test('selects chart points and filters the workshop results by period', async ({ page, isMobile }) => {
  const state = { ...createState(), total: 50, goal: 2 };
  bookCash(state, 'sales', 10, { modelId: 'fig', pieces: 1, cost: 2 });
  state.financeTime += PERIOD_SECONDS;
  bookCash(state, 'equipment', 20);
  state.financeTime += PERIOD_SECONDS;
  bookCash(state, 'sales', 30, { modelId: 'fig', pieces: 3, cost: 6 });
  state.financeTime += PERIOD_SECONDS;

  await page.goto('/');
  await page.getByRole('button', { name: 'Save & load', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Save & load' });
  await save.getByRole('textbox', { name: 'Import save' }).fill(JSON.stringify(state));
  await save.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('dialog', { name: 'Compare saves' }).getByRole('button', { name: 'Use imported save' }).click();
  // Since #570 a successful load closes the Save dialog and shows a short confirmation instead.
  await expect(save).toBeHidden();
  const loaded = page.getByRole('dialog', { name: 'Save loaded' });
  await expect(loaded.getByRole('status')).toHaveText('Save loaded. Click Continue to play.');
  await loaded.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(loaded).toBeHidden();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  // The results live in the pop-up of the HUD funds chip.
  await openFundsPanel(page);

  const panel = page.getByRole('region', { name: /^Workshop results/ });
  const chart = panel.getByRole('group', { name: 'Income and spending in 30-second intervals' });
  const points = chart.getByRole('button');
  const detail = panel.locator('.stats-detail').first();
  const from = panel.getByRole('combobox', { name: 'From', exact: true });
  const to = panel.getByRole('combobox', { name: 'To', exact: true });
  const totals = panel.locator('.stats-totals');
  const modelSales = panel.getByRole('table', { name: 'Sales by model' });

  await expect(points).toHaveCount(4);
  await expect(chart.locator('path').first()).toHaveAttribute('d', /C/);
  await expect(totals).toContainText(/40[\s\S]*20/);
  await expect(modelSales).toContainText('4 pcs');

  const expense = chart.getByRole('button', { name: /^About 60s ago/ });
  if (isMobile) await expense.tap();
  else {
    await expense.focus();
    await expense.press('Enter');
  }
  await expect(expense).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toContainText(/Equipment.*20/);

  await from.selectOption('1');
  await to.selectOption('2');
  await expect(points).toHaveCount(2);
  await expect(expense).toHaveAttribute('aria-pressed', 'true');
  await expect(totals).toContainText(/30[\s\S]*20/);
  await expect(modelSales).toContainText('3 pcs');

  await to.selectOption('1');
  await expect(points).toHaveCount(1);
  await expect(detail).toContainText(/Equipment.*20/);
  await expect(modelSales).toBeHidden();

  await panel.getByRole('button', { name: 'Last 5 min', exact: true }).click();
  await expect(points).toHaveCount(4);
  await expect(modelSales).toContainText('4 pcs');
  await expectHealthy(page);

  // Close the pop-up, switch the language in Settings, then check the Polish labels.
  await page.locator('.hud-pop').getByRole('button', { name: 'Close panel', exact: true }).click();
  await expect(page.locator('.hud-pop')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Polski', exact: true }).click();
  await page.getByRole('dialog', { name: 'Ustawienia' }).getByRole('button', { name: 'Zamknij', exact: true }).click();
  await openFundsPanel(page);
  const polishPanel = page.getByRole('region', { name: /^Wyniki warsztatu/ });
  await expect(polishPanel.getByRole('combobox', { name: 'Od', exact: true })).toBeVisible();
  await expect(polishPanel.getByRole('combobox', { name: 'Do', exact: true })).toBeVisible();
  await expectHealthy(page);
});
