import { expect, type Page } from '@playwright/test';
import { loadStage, type Stage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// The HUD tiles are how the player acts (#224): Funds opens the chart, Filament buys and switches filament, Stock goes to
// Sales and Compute to Research.

const tile = (page: Page, label: string) => page.locator('.chips .chip', { has: page.locator('small', { hasText: new RegExp(`^${label}$`) }) });
const state = (page: Page) => page.evaluate(() => window.__drk!.state());

async function start(page: Page, stage: Stage = 'workshop') {
  await page.goto('/#debug');
  await loadStage(page, stage);
}

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Taps are checked on the phone');
  test.use({ viewport: { width: 375, height: 667 } });

  for (const stage of ['workshop', 'space'] as const) {
    test(`the ${stage} HUD fits the main tiles and notification bell in two rows`, async ({ page }) => {
      await start(page, stage);
      const hud = page.locator('.hud');
      // The sticky bell shares the 44 px second row (#294). The 62 px first row,
      // 6 px gap, 12 px padding and 1 px border give a 125 px budget.
      expect(await hud.evaluate(e => e.getBoundingClientRect().height)).toBeLessThanOrEqual(125);
      const tops = await page.locator('.chips-main > .chip').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
      expect(tops.length).toBe(3);
      expect(new Set(tops).size).toBe(1);
      const bell = page.locator('.hud-notif .chip.notif');
      await expect(bell).toBeVisible();
      const [main, secondary, notifications] = await hud.locator('.chips-main, .chips-more, .hud-notif').evaluateAll(rows => rows.map(row => {
        const { top, bottom, height } = row.getBoundingClientRect();
        return { top, bottom, height };
      }));
      expect(notifications.top).toBeGreaterThanOrEqual(main.bottom);
      expect(notifications.top + notifications.height / 2).toBeCloseTo(secondary.top + secondary.height / 2);
      await expect(tile(page, 'Total playtime')).toBeHidden();
    });
  }

  test('the slim HUD controls respond across a 44 px touch area', async ({ page }) => {
    await start(page, 'factory');
    const hits = await page.locator('.hud').evaluate(hud => {
      const scroller = hud.closest<HTMLElement>('.app')!;
      scroller.scrollTop += hud.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      return Array.from(hud.querySelectorAll('.chips-more .has-act, .hud-notif .chip')).map(chip => {
        const { left, right, top, bottom } = chip.getBoundingClientRect();
        const x = (left + right) / 2;
        return [top - 7.5, bottom + 7.5].every(y => chip.contains(document.elementFromPoint(x, y)));
      });
    });
    expect(hits).toEqual([true, true, true]);
  });

  test('a tap on Filament opens a panel that buys filament and turns auto-buy off and on', async ({ page }) => {
    await start(page);
    await tile(page, 'Filament').tap();
    const panel = page.locator('.hud-pop.pop-fil');
    await expect(panel.getByRole('heading', { name: 'Filament in the printer' })).toBeVisible();
    const before = await state(page);
    const buy = panel.locator('.pop-buy .buy').first();
    await expect(buy).toBeEnabled();
    await buy.tap();
    // Income keeps flowing while the test runs, so the purchase is checked on the filament side: a whole spool arrived
    // (printing uses far less in that time).
    expect((await state(page)).fil).toBeGreaterThan(before.fil + before.spoolG / 2);

    const auto = panel.getByRole('checkbox');
    if (await auto.count()) {
      const on = await auto.isChecked();
      await auto.tap();
      await expect(auto).toBeChecked({ checked: !on });
      expect((await state(page)).amOn.autobuy).toBe(!on);
    }
    await expectHealthy(page);
  });

  test('the filament panel switches the material in the printer', async ({ page }) => {
    await start(page);
    await page.evaluate(() => window.__drk!.load({ ...window.__drk!.state(), materialStock: { ...window.__drk!.state().materialStock, petg: 5000 } }));
    await tile(page, 'Filament').tap();
    const petg = page.locator('.hud-pop.pop-fil .pop-materials button', { hasText: 'PETG' });
    await petg.tap();
    await expect.poll(async () => (await state(page)).materialId).toBe('petg');
    await expect(petg).toHaveAttribute('aria-pressed', 'true');
  });

  test('a tap on Compute goes to the Research tab', async ({ page }) => {
    await start(page);
    await tile(page, 'Compute').tap();
    await expect.poll(async () => (await state(page)).tab).toBe('r');
    await expect(page.locator('.dock .tab', { hasText: 'Research' })).toHaveAttribute('aria-current', 'page');
  });

  test('the stock panel opens the Sales dialog', async ({ page }) => {
    await start(page);
    await tile(page, 'In stock').tap();
    await page.locator('.hud-pop.pop-stock').getByRole('button', { name: 'Go to Sales' }).tap();
    await expect(page.locator('.hud-pop')).toHaveCount(0);
    const sales = page.getByRole('dialog', { name: /^Sales: / });
    await expect(sales).toBeVisible();
    await sales.getByRole('button', { name: 'Close Sales' }).tap();
    await expect(sales).toBeHidden();
    await expect(page.locator('.dock .tab').first()).toHaveAttribute('aria-current', 'page');
  });

  test('total playtime is in Settings', async ({ page }) => {
    await start(page);
    await page.locator('.mset button').first().tap();
    await expect(page.locator('.settings-dialog .set-playtime')).toContainText('Total playtime');
  });
});

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Hover is checked on desktop');

  test('the filament hover panel buys filament and Compute opens Research', async ({ page }) => {
    await start(page);
    await tile(page, 'Filament').hover();
    const panel = page.locator('.hud-pop.pop-fil');
    const before = await state(page);
    await panel.locator('.pop-buy .buy').first().click();
    expect((await state(page)).fil).toBeGreaterThan(before.fil + before.spoolG / 2);
    await expect(tile(page, 'Total playtime')).toBeVisible();

    await page.mouse.move(5, 700);
    await expect(panel).toHaveCount(0);
    await tile(page, 'Compute').click();
    await expect(page.locator('.hud [role="tab"].tabR')).toHaveAttribute('aria-selected', 'true');
  });
});
