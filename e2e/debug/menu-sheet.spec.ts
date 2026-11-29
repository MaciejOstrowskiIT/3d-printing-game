import { expect, type Page } from '@playwright/test';
import space from '../../promo/states/space.json' with { type: 'json' };
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { expectHealthy, test } from '../helpers';

/** Both phone docks: the workshop one (Print in the middle) and the space one (the main tabs). `missing` is an
 *  achievement the save has earned but not recorded yet, so it unlocks (and gets the new-content dot) on the next tick. */
const STAGES = [['workshop', workshop, 'k1'], ['space', space, 'm1']] as const;

async function start(page: Page, save: object) {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(save));
}

test.describe('phone dock Menu', () => {
  test.skip(({ isMobile }) => !isMobile, 'The dock is the phone navigation');
  test.use({ viewport: { width: 375, height: 667 } });

  for (const [stage, save, missing] of STAGES) {
    test.describe(stage, () => {
      test('Menu → Settings opens the Settings dialog in two taps, and the focus comes back to Menu', async ({ page }) => {
        await start(page, save);
        const menu = page.locator('.dock').getByRole('button', { name: /^Menu/ }); // an achievement may unlock while the test plays
        await expect(menu).toBeInViewport();
        await menu.tap();
        const sheet = page.getByRole('dialog', { name: 'Menu' });
        await expect(sheet).toBeVisible();
        await expect(menu).toHaveAttribute('aria-expanded', 'true');
        await expect(sheet.getByRole('button', { name: 'Close panel' })).toBeFocused();
        // The sheet sits on screen, above the dock.
        const box = await sheet.locator('.modal-box').evaluate(e => {
          const r = e.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, dock: document.querySelector('.dock')!.getBoundingClientRect().top };
        });
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(box.dock);
        await sheet.getByRole('button', { name: 'Settings', exact: true }).tap();
        const settings = page.getByRole('dialog', { name: 'Settings' });
        await expect(settings).toBeVisible();
        await expect(sheet).toBeHidden();
        await page.keyboard.press('Escape');
        await expect(settings).toBeHidden();
        await expect(menu).toBeFocused();
        await expectHealthy(page);
      });

      test('Menu → Achievements opens the view in two taps and marks Menu current', async ({ page }) => {
        await start(page, save);
        const menu = page.locator('.dock').getByRole('button', { name: /^Menu/ }); // an achievement may unlock while the test plays
        await menu.tap();
        await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Achievements/ }).tap();
        await expect(page.getByRole('heading', { name: 'Achievements', exact: true })).toBeVisible();
        await expect(menu).toHaveAttribute('aria-current', 'page');
        await expect(menu).toHaveAttribute('aria-expanded', 'false');
        await expectHealthy(page);
      });

      test('the sheet closes on ×, on Escape and on a tap outside, with the focus back on Menu', async ({ page }) => {
        await start(page, save);
        const menu = page.locator('.dock').getByRole('button', { name: /^Menu/ }); // an achievement may unlock while the test plays
        const sheet = page.getByRole('dialog', { name: 'Menu' });
        await menu.tap();
        await sheet.getByRole('button', { name: 'Close panel' }).tap();
        await expect(sheet).toBeHidden();
        await expect(menu).toBeFocused();
        await menu.tap();
        await expect(sheet).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(menu).toBeFocused();
        await menu.tap();
        await expect(sheet).toBeVisible();
        await page.touchscreen.tap(187, 40);
        await expect(sheet).toBeHidden();
        await expect(menu).toBeFocused();
        await expectHealthy(page);
      });

      test('a new achievement puts a dot on Menu and on its row until the view is opened', async ({ page }) => {
        await start(page, { ...save, ach: save.ach.filter(id => id !== missing) });
        const menu = page.locator('.dock').getByRole('button', { name: /^Menu/ });
        await expect(menu.locator('.new-content-dot')).toBeVisible();
        await expect(menu).toHaveAccessibleName('Menu (new content)');
        await menu.tap();
        const row = page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Achievements/ });
        await expect(row.locator('.new-content-dot')).toBeVisible();
        await row.tap();
        await expect(menu.locator('.new-content-dot')).toHaveCount(0);
        await expectHealthy(page);
      });
    });
  }
});
