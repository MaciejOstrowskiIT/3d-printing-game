import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { openSales, test } from '../helpers';

for (const { locale, price, input, presets, expected, increase, decrease } of [
  { locale: 'pl-PL', price: 'Cena za sztukę', input: '12,50 zł', presets: 'Szybkie ceny',
    expected: ['12,50', '12,63', '13,26', '13,13', '12,47'], increase: 'Podnieś cenę o ', decrease: 'Obniż cenę o ' },
  { locale: 'en-US', price: 'Price each', input: '$12.50', presets: 'Quick prices',
    expected: ['12.50', '12.63', '13.26', '13.13', '12.47'], increase: 'Increase price by ', decrease: 'Decrease price by ' },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('sets and adjusts the price per piece', async ({ page }) => {
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await page.evaluate(save => window.__drk!.load(save), { ...createState(), goal: 1, total: 10 });
      await openSales(page);

      const field = page.getByRole('textbox', { name: price });
      await field.fill(input);
      await field.press('Enter');
      await expect(field).toHaveValue(expected[0]);

      await page.getByRole('button', { name: increase + '1%', exact: true }).click();
      await expect(field).toHaveValue(expected[1]);
      await page.getByRole('button', { name: increase + '5%', exact: true }).click();
      await expect(field).toHaveValue(expected[2]);
      await page.getByRole('button', { name: decrease + '1%', exact: true }).click();
      await expect(field).toHaveValue(expected[3]);
      await page.getByRole('button', { name: decrease + '5%', exact: true }).click();
      await expect(field).toHaveValue(expected[4]);

      await field.fill('0');
      await field.press('Enter');
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      // Escape drops the invalid draft and closes the dialog; the price is still the last valid one.
      await field.press('Escape');
      await expect(field).toBeHidden();
      await openSales(page);
      await expect(field).toHaveValue(expected[4]);

      // The middle quick price is the best one: pressing it marks it and puts the slider in the middle of its track.
      const best = page.getByRole('group', { name: presets }).getByRole('button').nth(1);
      await best.click();
      await expect(best).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.price-slider input[type=range]')).toHaveValue('0');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    test('uses scientific notation until the player edits the exact cents', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ notation: 'scientific' })));
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
      await page.evaluate(save => {
        window.__drk!.advanceBot!(0);
        window.__drk!.load(save);
        window.__drk!.act('price:fig:set:1234567');
      }, { ...createState(), goal: 1, total: 10 });
      await openSales(page);

      const field = page.getByRole('textbox', { name: price });
      const separator = locale === 'pl-PL' ? ',' : '.';
      await expect(field).toHaveValue(`1${separator}23e+4`);
      await field.focus();
      await expect(field).toHaveValue(`12345${separator}67`);
      await field.fill(`12400${separator}50`);
      await field.press('Enter');
      await expect(field).toHaveValue(`12400${separator}50`);
      await field.blur();
      await expect(field).toHaveValue(`1${separator}24e+4`);
    });
  });
}
