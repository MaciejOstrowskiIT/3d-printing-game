import { expect, type Locator, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// Phone notification toasts are a banner at the top of the screen, always in the same place (#316, #540): they never
// move or hide while the page scrolls, and a stack of them stays clear of the dock and the Print button.
// Achievement toasts sit right above the dock.

const box = (l: Locator) => l.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
const dockTop = (page: Page) => page.locator('.dock > *').evaluateAll(els => Math.min(...els.map(e => e.getBoundingClientRect().top)));

const scrollPhone = (page: Page, to: 'top' | 'middle' | 'end') => page.evaluate(v => {
  const app = document.querySelector<HTMLElement>('.app')!;
  const max = app.scrollHeight - app.clientHeight;
  app.scrollTop = v === 'top' ? 0 : v === 'middle' ? max / 2 : max;
}, to);

async function openWorkshop(page: Page) {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));
}

// A breakdown that happens after the save loaded is news, so it gets a toast; more come from the debug hook.
async function showToasts(page: Page, count: number) {
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));
  await expect(page.locator('.note-toast', { hasText: /breakdown/i })).toBeVisible();
  await page.evaluate(n => {
    for (let i = 1; i < n; i++) window.__drk!.pushNote!({ icon: '🔔', title: 'Test', body: `Toast #540 ${i}`, target: 'orders' });
  }, count);
  // The game keeps running, so a real notification may join the stack of three: count every toast.
  await expect.poll(() => page.locator('.note-toast').count()).toBeGreaterThanOrEqual(count);
}

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Toast placement is checked on the phone');

  for (const [width, height] of [[375, 667], [390, 844]] as const) {
    for (const count of [1, 3]) {
      test(`${count} toast(s) stay at the top in the same place at rest and while scrolled at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await openWorkshop(page);
        await showToasts(page, count);
        const stack = page.locator('.note-toasts');
        const first = await box(stack);
        expect(first.top, 'a banner at the very top of the screen').toBeLessThanOrEqual(12);
        for (const at of ['top', 'middle', 'end', 'top'] as const) {
          await scrollPhone(page, at);
          await page.waitForTimeout(150);
          await expect(stack, `shown with the page scrolled to the ${at}`).toBeVisible();
          await expect(page.locator('.note-toast').first()).toBeInViewport({ ratio: 1 });
          const t = await box(stack);
          expect(t.top, `same place with the page scrolled to the ${at}`).toBeCloseTo(first.top, 0);
          expect(t.bottom, 'clear of the dock and the Print button').toBeLessThanOrEqual(await dockTop(page));
        }
        // All of them fit without scrolling inside the stack.
        expect(await stack.evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
        await expectHealthy(page);
      });
    }
  }

  test('a notification toast does not move during a smooth scroll', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 665 });
    await openWorkshop(page);
    await showToasts(page, 1);
    // Scroll 12 px a frame from the top to the end and read the stack's top every frame.
    const tops = await page.evaluate(() => new Promise<number[]>(done => {
      const app = document.querySelector<HTMLElement>('.app')!;
      const stack = document.querySelector('.note-toasts')!;
      const seen: number[] = [];
      const step = () => {
        seen.push(stack.getBoundingClientRect().top);
        if (app.scrollTop + app.clientHeight >= app.scrollHeight - 1 || seen.length > 200) return done(seen);
        app.scrollTop += 12;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }));
    expect(tops.length).toBeGreaterThan(10);
    expect(Math.max(...tops) - Math.min(...tops), 'toast top range while scrolling').toBeLessThanOrEqual(0.5);
  });

  test('an achievement toast shows right above the dock and the Print button', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 665 });
    await page.goto('/#debug');
    // Loading the research save unlocks a few achievements, so their toast shows.
    await loadStage(page, 'research');
    const toast = page.locator('.toast').first();
    await expect(toast).toBeVisible();
    const t = await box(toast);
    const dock = await dockTop(page);
    expect(t.bottom, 'clear of the dock and the Print button').toBeLessThanOrEqual(dock);
    expect(t.bottom, 'right above the dock, not mid-screen').toBeGreaterThan(dock - 24);
    await expectHealthy(page);
  });
});
