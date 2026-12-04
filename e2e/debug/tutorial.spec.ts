import { expect } from '@playwright/test';
import { test } from '../helpers';

/** Plays the tutorial to the end on a desktop, a tablet-sized viewport and an iPhone SE sized screen, and checks that the
 *  main save in localStorage is never written meanwhile. */
for (const [name, size] of [
  ['desktop', { width: 1280, height: 800 }],
  ['tablet', { width: 941, height: 1353 }],
  ['375×667', { width: 375, height: 667 }],
] as const) {
  test(`tutorial plays to the end (${name})`, async ({ page }, info) => {
    test.skip(info.project.use.isMobile === true && name !== '375×667', 'wide viewports run in the desktop project');
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await page.goto('/');
    // No save: the first-launch offer is shown; the tutorial button is also always on the title screen.
    await expect(page.locator('.tut-offer')).toBeVisible();
    const mainBefore = await page.evaluate(() => localStorage.getItem('drukarnia-v3'));
    await page.locator('.tut-offer .pbtn').click();
    const card = page.locator('.tut-card');
    const step = (id: string) => expect(page.locator('.tut')).toHaveAttribute('data-step', id, { timeout: 40_000 });
    const tap = async (selector: string) => {
      const target = page.locator(selector).filter({ visible: true }).first();
      if (info.project.use.hasTouch) await target.tap({ timeout: 5000 });
      else await target.click({ timeout: 5000 });
    };
    const buySpool = async () => {
      await tap('[data-pop=fil]');
      await expect(page.locator('.tut-spot')).toHaveClass(/\bbuy\b/);
      await expect(card.locator('#tut-text')).toBeVisible();
      await tap('.pop-buy button');
    };
    await expect(card).toBeVisible();
    await step('print');
    await tap('.pbtn');
    await step('sell');
    if (size.width <= 820) await tap('.dock [data-tut=sales]');
    else {
      await tap('[data-pop=stock]');
      await tap('.pop-stock .pop-go');
    }
    await expect(page.locator('dialog[open] .workshop-sales')).toBeVisible();
    await tap('.workshop-sales .x');
    await step('filament');
    await buySpool();
    await step('printer');
    await tap('.workshop-production button.buy >> nth=1');
    await step('chart');
    await tap('[data-pop=funds]');
    await expect(page.locator('.hud-pop')).toBeVisible();
    await step('research');
    await page.keyboard.press('Escape');            // closes the panel first, not the tutorial
    await expect(card).toBeVisible();
    await tap('[data-tut=research]');
    await tap('#n-profil.ready');
    await step('out');
    await buySpool();
    await step('menu');
    if (await page.locator('.hud-pop').count()) await page.keyboard.press('Escape'); // Escape with nothing open would skip the tutorial
    await tap(size.width < 500 ? '.dock .menu-btn' : '[data-pop=notif]');
    await expect(page.locator('.tut-card h2')).toHaveText(/basics|podstawy/, { timeout: 10_000 });
    if (await page.locator('.hud-pop, dialog[open]').count()) await page.keyboard.press('Escape');
    await page.locator('.tut-card .pbtn').click();
    await expect(page.locator('.title-screen')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('drukarnia-v3'))).toBe(mainBefore);
    expect(await page.evaluate(() => localStorage.getItem('drukarnia-tutorial'))).toBeNull();
  });
}

test('Escape skips the tutorial and the title screen comes back', async ({ page }) => {
  await page.goto('/');
  await page.locator('.title-actions button', { hasText: /Tutorial|Samouczek/ }).click();
  await expect(page.locator('.tut-card')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.title-screen')).toBeVisible();
});
