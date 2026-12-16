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

// F-034: the text block of the daily row keeps its size (and so its position) whichever state the row is in.
test.describe('daily row stability, narrow card', () => {
  test.use({ viewport: { width: 360, height: 800 } });
  test('the daily row text keeps its size and place when the order appears and ships', async ({ page }) => {
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    const save = { ...createState(), goal: BAL.dailyFromGoal, inv: 1e6 };
    await page.evaluate(s => window.__drk!.load(s), save);
    const row = page.locator('.orders-card .ord-row.daily');
    const main = row.locator('.ord-main');
    await expect(row).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const measure = () => main.evaluate(el => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height) }; });
    const waiting = await measure();
    await page.evaluate(() => {
      const now = new Date();
      window.__drk!.act(`day:${Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000)}`);
    });
    await expect(row.getByRole('button', { name: /^Ship \(/ })).toBeVisible();
    const before = await measure();
    expect(Math.abs(before.height - waiting.height)).toBeLessThanOrEqual(2);
    expect(Math.abs(before.top - waiting.top)).toBeLessThanOrEqual(2);
    await row.getByRole('button', { name: /^Ship \(/ }).click();
    await expect(row).toContainText('Shipped');
    const after = await measure();
    expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(2);
    expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(2);
  });
});
