import { expect, type Page } from '@playwright/test';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

const box = (page: Page, selector: string) => page.locator(selector).first().evaluate(e => {
  const r = e.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
});

for (const width of [360, 390, 430]) {
  test.describe(`phone ${width} px`, () => {
    test.beforeEach(({ isMobile }) => { test.skip(!isMobile, 'phone layout only'); });

    test('the space dock fits its tabs in one row', async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/#debug');
      await loadStage(page, 'space');
      const tabs = page.locator('.dock .tab');
      await expect(tabs).toHaveCount(3);
      const boxes = await tabs.evaluateAll(els => els.map(e => {
        const r = e.getBoundingClientRect();
        const label = e.querySelector('span')!; // not cut off with an ellipsis
        return { top: Math.round(r.top), left: r.left, right: r.right, fits: label.scrollWidth <= label.clientWidth };
      }));
      expect(new Set(boxes.map(b => b.top)).size).toBe(1);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right);
      expect(boxes.at(-1)!.right).toBeLessThanOrEqual(width);
      expect(boxes.every(b => b.fits)).toBe(true);
    });

    test('the ALPHA badge stays inside the Orders card header', async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/#debug');
      await loadStage(page, 'workshop');
      await expect(page.locator('.orders-top .orders-card')).toBeVisible();
      const badge = await box(page, '.alpha-badge');
      const header = await box(page, '.orders-top .orders-card .ch');
      const title = await box(page, '.orders-top .orders-card h2');
      expect(badge.top).toBeGreaterThanOrEqual(header.top);
      expect(badge.bottom).toBeLessThanOrEqual(header.bottom);
      expect(badge.right).toBeLessThanOrEqual(header.right);
      expect(badge.left).toBeGreaterThan(title.right);
    });
  });
}
