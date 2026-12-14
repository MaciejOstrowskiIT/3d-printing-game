import { expect, test as base, type Page } from '@playwright/test';

const errorsByPage = new WeakMap<Page, string[]>();

/** Smallest tap target the specs accept: 44 px, less a hair for sub-pixel layout (a 44 px rule can measure
 *  43.99997 px after zoom or text scaling). Use it instead of a bare 44 in `toBeGreaterThanOrEqual`. */
export const MIN_TAP = 44 - 0.01;

// Register listeners before navigation so startup errors are included.
export const test = base.extend({
  page: async ({ page }, use) => {
    // Start loading every declared font face as soon as the page has loaded, not only the faces on screen. A panel or
    // dialog opened later would otherwise start its font after `document.fonts.ready` has resolved, and a fresh browser
    // (tests run fully parallel, so nothing is cached from an earlier test) would be measured with the fallback font.
    await page.addInitScript(() => {
      addEventListener('load', () => {
        document.fonts.forEach(face => { if (face.status === 'unloaded') face.load().catch(() => undefined); });
      });
    });
    const errors: string[] = [];
    errorsByPage.set(page, errors);
    page.on('console', message => {
      if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
    });
    page.on('pageerror', error => errors.push(`pageerror: ${error.stack ?? error.message}`));
    await use(page);
  },
});

/** Opens the HUD notification panel (hover on desktop, tap on a phone). Messages, breakdowns and market offers live there. */
export async function openNotifications(page: Page) {
  await page.locator('.chip.notif:visible').click();
  await expect(page.locator('.hud-pop.pop-notif')).toBeVisible();
}

/** Opens the HUD funds panel (hover on desktop, tap on a phone): the finance chart lives there. */
export async function openFundsPanel(page: Page) {
  await page.locator('.chips .chip.has-pop').first().click();
  await expect(page.locator('.hud-pop.pop-funds')).toBeVisible();
}

/** Opens the Sales dialog of the main model through the stock panel, the way in on every screen size. */
export async function openSales(page: Page) {
  await page.locator('[data-pop=stock]:visible').click();
  await page.locator('.hud-pop.pop-stock .pop-go').click();
  const box = page.locator('dialog.sales-dialog[open] .workshop-sales');
  await expect(box).toBeVisible();
  // Measure only after the open animation (a short scale-in) has finished.
  await box.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => undefined));
}

export async function expectHealthy(page: Page) {
  const errors = errorsByPage.get(page);
  if (!errors) throw new Error('Use the test fixture from e2e/helpers to capture browser errors.');
  const text = await page.locator('body').innerText();
  expect(errors, 'Browser errors since the page was created').toEqual([]);
  expect(text, 'Visible game text should contain no invalid values').not.toMatch(/NaN|undefined|Infinity|\[object/);
}
