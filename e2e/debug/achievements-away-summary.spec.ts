import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { openAwaySummary } from '../fixtures';
import { expectHealthy, test } from '../helpers';

const now = new Date('2026-02-03T12:00:00Z');

for (const language of [
  { locale: 'en-US', resume: 'Continue', welcome: 'Welcome back', chart: 'Sales revenue over time', dismiss: 'Collect', clicker: 'Clicker progress', rare: 'Rare', secret: 'Secret' },
  { locale: 'pl-PL', resume: 'Kontynuuj', welcome: 'Witaj z powrotem', chart: 'Przychód ze sprzedaży w czasie', dismiss: 'Odbierz', clicker: 'Postęp osiągnięcia Klikacz', rare: 'Rzadkie', secret: 'Sekretne' },
]) {
  test.describe(language.locale, () => {
    test.use({ locale: language.locale });
    test('shows real offline sales and achievement details', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.clock.setFixedTime(now);
      await page.route(url => url.searchParams.has('_clock'), route => route.fulfill({ status: 200, headers: { Date: now.toUTCString() } }));
      const state = {
        ...createState(), goal: 6, tab: 'a', total: 750, manualWork: 640, auto: 9, fil: 8000, inv: 20, zl: 1500,
        dem: 8, serverThrough: +now - 12 * 60_000, ach: ['first', 'auto1'],
      };
      await page.addInitScript(save => localStorage.setItem('drukarnia-v3', JSON.stringify(save)), state);
      await page.goto('/#debug');
      await page.getByRole('button', { name: language.resume, exact: true }).click();

      const dialog = page.getByRole('dialog', { name: language.welcome });
      const figure = dialog.getByRole('figure', { name: language.chart });
      await expect(figure).toBeVisible();
      const bars = figure.locator('.away-earnings-bars i');
      await expect(bars).toHaveCount(12);
      const heights = await bars.evaluateAll(elements => elements.map(bar => Number.parseFloat((bar as HTMLElement).style.height)));
      expect(heights[0]).toBeGreaterThan(0);
      expect(heights.at(-1)).toBe(0);

      await dialog.getByRole('button', { name: language.dismiss }).click();
      await expect(dialog).toHaveCount(0);
      const progress = page.getByRole('progressbar', { name: language.clicker });
      await expect(progress).toHaveAttribute('value', '640');
      await expect(progress).toHaveAttribute('max', '1000');
      const overflow = await page.locator('.ach-progress span').evaluateAll(labels => labels.some(label =>
        label.getBoundingClientRect().right > label.closest('.ach')!.getBoundingClientRect().right));
      expect(overflow).toBe(false);
      await expect(page.locator('.ach-rarity.rare').first()).toHaveText(language.rare);
      const secret = page.locator('.ach').filter({ has: page.locator('.ach-rarity.secret') });
      await expect(secret.locator('.ach-rarity')).toHaveText(language.secret);
      await expect(secret.locator('.ach-head b')).toHaveText('???');
      await expect(secret.locator('.ach-ico')).toHaveText('?');
      await expectHealthy(page);
    });
  });
}

test('fits the activity timeline and Collect on an iPhone SE viewport', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
  const dialog = await openAwaySummary(page);
  await expect(dialog.getByText('Orders delivered')).toBeVisible();
  await expect(dialog.getByText('Reputation points')).toBeVisible();
  await expect(dialog.getByText(/^Filament ran out after /)).toBeVisible();
  await expect(dialog.getByText(/Enable filament auto-buy/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Watch an ad: ×2/ })).toBeVisible();
  const box = dialog.locator('.modal-box');
  expect(await box.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Collect', exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

// F-033: the summary opens by itself, so it has no opener to give the focus back to.
for (const close of ['Escape', 'Collect'] as const) {
  test(`keeps keyboard focus on a game control after ${close}`, async ({ page }) => {
    const dialog = await openAwaySummary(page);
    if (close === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Collect', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const active = await page.evaluate(() => ({ tag: document.activeElement?.tagName, game: !!document.activeElement?.closest('aside.side, .tabs, .dock') }));
    expect(active).toEqual({ tag: 'BUTTON', game: true });
  });
}
