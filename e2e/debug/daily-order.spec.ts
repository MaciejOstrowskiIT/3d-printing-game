import { expect } from '@playwright/test';
import { BAL } from '../../src/content/balance';
import { createState } from '../../src/core/state';
import { test } from '../helpers';

const languages = [
  {
    locale: 'pl-PL',
    ship: /^Wyślij \(/,
    streak: 'dzień serii:',
    limit: 'Wyślij z zapasu do końca dnia.',
    done: 'Wysłane ✓ · kolejne jutro',
    log: 'Dziennik warsztatu',
    shipped: /Zamówienie dnia wysłane: .+\. Dzień serii: 1\./,
  },
  {
    locale: 'en-US',
    ship: /^Ship \(/,
    streak: 'streak day',
    limit: 'Ship from stock by the end of the day.',
    done: 'Shipped ✓ · next one tomorrow',
    log: 'Workshop log',
    shipped: /Order of the day shipped: .+\. Streak day 1\./,
  },
];

for (const { locale, ship, streak, limit, done, log, shipped } of languages) {
  test.describe(locale, () => {
    test.use({ locale });

    test('explains when the next daily order is available', async ({ page }) => {
      const state = { ...createState(), goal: BAL.dailyFromGoal, inv: 1e6 };
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      const day = await page.evaluate(save => {
        const debug = window.__drk!;
        const now = new Date();
        const today = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
        debug.load(save);
        debug.act(`day:${today}`);
        return today;
      }, state);

      // The order of the day is the second row of the Orders card at the top of the Workshop (desktop and phone).
      const row = page.locator('.orders-card .ord-row.daily');
      const shipButton = row.getByRole('button', { name: ship });
      await expect(row).toBeVisible();
      await expect(row).toContainText(limit);
      await expect(row.locator('.ord-tag')).toHaveText(`${streak} 1`);
      await shipButton.click();
      // Shipped: the row says so (same height) and the log confirms the streak.
      await expect(shipButton).toHaveCount(0);
      await expect(row).toContainText(done);
      await expect(page.getByRole('region', { name: log, exact: true })).toContainText(shipped);

      expect(await page.evaluate(today => window.__drk!.act(`day:${today}`), day)).toBe(false);
      await expect(shipButton).toHaveCount(0);

      expect(await page.evaluate(tomorrow => window.__drk!.act(`day:${tomorrow}`), day + 1)).toBe(true);
      await expect(row.locator('.ord-tag')).toHaveText(`${streak} 2`);
      await expect(shipButton).toBeEnabled();
    });
  });
}
