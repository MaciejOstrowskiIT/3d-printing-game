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

test.describe('phone App Shell (#343)', () => {
  test.beforeEach(({ isMobile }) => { test.skip(!isMobile, 'phone layout only'); });

  test('the game badge scrolls away from the sticky HUD in space', async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'space');
    const badge = page.locator('.app > .alpha-badge');
    await expect(badge).toBeInViewport();
    await page.locator('.app').evaluate(app => { app.scrollTop = app.scrollHeight; });
    await expect(badge).not.toBeInViewport();
  });

  test('scrolls inside .app while locking the root document and keeping .dock pinned at 393x558', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 558 });
    await page.goto('/#debug');
    await loadStage(page, 'workshop');

    const before = await page.evaluate(() => {
      const app = document.querySelector<HTMLElement>('.app')!;
      const dock = document.querySelector<HTMLElement>('.dock')!;
      const doc = document.documentElement;
      return {
        docScrollable: doc.scrollHeight > doc.clientHeight,
        appOverflowY: getComputedStyle(app).overflowY,
        appScrollable: app.scrollHeight > app.clientHeight,
        dockPosition: getComputedStyle(dock).position,
        dockBottom: dock.getBoundingClientRect().bottom,
        innerHeight,
      };
    });
    expect(before.docScrollable).toBe(false);
    expect(before.appOverflowY).toBe('auto');
    expect(before.appScrollable).toBe(true);
    expect(before.dockPosition).toBe('relative');
    expect(Math.abs(before.dockBottom - before.innerHeight)).toBeLessThanOrEqual(1);

    // Scroll .app all the way to the bottom: document stays unscrolled, HUD sticks at top, dock stays put,
    // and the ALPHA badge scrolls away with the Orders card header instead of staying pinned.
    const atBottom = await page.evaluate(() => {
      const app = document.querySelector<HTMLElement>('.app')!;
      app.scrollTop = app.scrollHeight;
      return {
        windowScrollY: window.scrollY,
        appScrollTop: app.scrollTop,
        hudTop: document.querySelector('.hud')!.getBoundingClientRect().top,
        dockBottom: document.querySelector('.dock')!.getBoundingClientRect().bottom,
        badgeBottom: document.querySelector('.alpha-badge')!.getBoundingClientRect().bottom,
        headerBottom: document.querySelector('.orders-top .orders-card .ch')!.getBoundingClientRect().bottom,
        innerHeight,
      };
    });
    expect(atBottom.windowScrollY).toBe(0);
    expect(atBottom.appScrollTop).toBeGreaterThan(0);
    expect(Math.abs(atBottom.hudTop)).toBeLessThanOrEqual(1);
    expect(Math.abs(atBottom.dockBottom - atBottom.innerHeight)).toBeLessThanOrEqual(1);
    expect(atBottom.badgeBottom).toBeLessThanOrEqual(0);
    expect(atBottom.badgeBottom).toBeLessThanOrEqual(atBottom.headerBottom);

    // A dock page button resets .app scrollTop back to 0 (the second dock button, Sales, opens a dialog instead).
    await page.locator('.dock .tab').first().click();
    const afterSwitch = await page.evaluate(() => document.querySelector<HTMLElement>('.app')!.scrollTop);
    expect(afterSwitch).toBe(0);
  });
});

test('PageDown scrolls .app right after load in a narrow 800 px window (#343)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop keyboard scrolling in a narrow window');
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto('/#debug');
  await loadStage(page, 'workshop');

  const before = await page.evaluate(() => document.querySelector<HTMLElement>('.app')!.scrollTop);
  expect(before).toBe(0);

  await page.keyboard.press('PageDown');
  const after = await page.evaluate(() => document.querySelector<HTMLElement>('.app')!.scrollTop);
  expect(after).toBeGreaterThan(0);
});
