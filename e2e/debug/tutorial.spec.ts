import { expect } from '@playwright/test';
import { test } from '../helpers';

/** Plays the tutorial to the end with real clicks, on a desktop and on an iPhone SE sized screen, and checks that the
 *  main save in localStorage is never written meanwhile. */
for (const [name, size] of [['desktop', { width: 1280, height: 800 }], ['375×667', { width: 375, height: 667 }]] as const) {
  test(`tutorial plays to the end (${name})`, async ({ page }, info) => {
    test.skip(name === 'desktop' ? info.project.use.isMobile === true : false, 'the desktop run is for the desktop project');
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await page.goto('/');
    // No save: the first-launch offer is shown; the tutorial button is also always on the title screen.
    await expect(page.locator('.tut-offer')).toBeVisible();
    const mainBefore = await page.evaluate(() => localStorage.getItem('drukarnia-v3'));
    await page.locator('.tut-offer .pbtn').click();
    const card = page.locator('.tut-card');
    const step = (n: number) => expect(page.locator('.tut-count')).toHaveText(new RegExp(`${n} (of|z) 8`), { timeout: 40_000 });
    const tap = (selector: string) => page.locator(selector).filter({ visible: true }).first().click();
    await expect(card).toBeVisible();
    await step(1);
    await tap('.pbtn');
    await step(2);                                  // sell: the shop sells on its own
    await step(3);
    await tap('.materials .material-actions button.buy');
    await step(4);
    await tap('.workshop-production button.buy >> nth=1');
    await step(5);
    await tap('[data-pop=funds]');
    await expect(page.locator('.hud-pop')).toBeVisible();
    await step(6);
    await page.keyboard.press('Escape');            // closes the panel first, not the tutorial
    await expect(card).toBeVisible();
    await tap('[data-tut=research]');
    await tap('.tree .node.ready');
    await step(7);
    await tap('[data-pop=fil]');
    await tap('.pop-buy button');
    await step(8);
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
