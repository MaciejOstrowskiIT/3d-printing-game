import { expect } from '@playwright/test';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

test.describe('research tree filters', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'research');
    await page.evaluate(() => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), tab: 'r', ops: 1e9, zl: 1e9 })); });
    await expect(page.locator('.tree')).toBeVisible();
  });

  test('phones start on what can be bought now, so a ready research is one tap away', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the default filter only applies on phones');
    const nodes = page.locator('.tree .ncell:not(.off) .node');
    await expect(nodes.first()).toBeVisible();
    await expect(page.locator('.tree .ncell:not(.off) .node:not(.ready)')).toHaveCount(0);
    await page.locator('.tree-info-btn').click();
    await expect(page.locator('#tree-help-pop .legend')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tree-help-pop')).toHaveCount(0);
    await page.locator('.tree-filter-btn').click();
    await expect(page.locator('.tfilter .seg button[aria-pressed="true"]')).toHaveText(/Available now/);
  });

  test('All and Unlocked change the list, and the search finds a research', async ({ page, isMobile }) => {
    const shown = page.locator('.tree .ncell:not(.off) .node');
    if (isMobile) await page.locator('.tree-filter-btn').click();
    await page.locator('.tfilter .seg button', { hasText: 'All' }).click();
    const all = await page.locator('.tree .node').count();
    await page.locator('.tfilter .seg button', { hasText: 'Unlocked' }).click();
    expect(await page.locator('.tree .node.done').count()).toBeGreaterThan(0);
    await expect(page.locator('.tree .node:not(.done)')).toHaveCount(0);
    await page.locator('.tfilter .seg button', { hasText: 'All' }).click();
    const name = (await page.locator('.tree .node b').first().textContent())!;
    await page.locator('.tsearch').fill(name.slice(0, 5));
    expect(await page.locator('.tree .node').count()).toBeLessThanOrEqual(all);
    await expect(shown.first()).toBeVisible();
    await page.locator('.tsearch').fill('zzzz-no-such-thing');
    await expect(page.locator('.tree .node')).toHaveCount(0);
    await expect(page.locator('.tree-none')).toBeVisible();
  });

  test('Unlocked shows the empty state only when the displayed branches have no matches', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Tablet and desktop breakpoints in the wide shell');
    await page.setViewportSize({ width: 834, height: 1100 });
    await page.evaluate(() => {
      window.__drk!.load({ ...window.__drk!.state(), br: 1, done: ['profil'] });
    });
    await page.getByRole('button', { name: 'Unlocked', exact: true }).click();
    const node = page.locator('.tree #n-profil');
    const empty = page.locator('.tree-none');
    await expect(node).toBeVisible();
    await expect(empty).toBeHidden();

    const production = page.locator('.brsel').getByRole('button', { name: /^Production/ });
    await production.click();
    await expect(production).toHaveAttribute('aria-pressed', 'true');
    await expect(node).toBeHidden();
    await expect(empty).toHaveText('No research matches.');

    await page.setViewportSize({ width: 960, height: 1100 });
    await expect(node).toBeVisible();
    await expect(empty).toBeHidden();
  });
});
