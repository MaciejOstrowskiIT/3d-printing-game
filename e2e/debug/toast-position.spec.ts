import { expect, type Locator, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// #316: on a phone the HUD only reaches the top of the screen once the page scrolls, and toasts used to pop up in the
// middle of the screen. Notification toasts belong at the top, achievement toasts right above the dock.

const box = (l: Locator) => l.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
const height = (page: Page) => page.evaluate(() => innerHeight);

const scrollPhone = (page: Page, y: number | 'end') => page.evaluate(v => {
  const app = document.querySelector<HTMLElement>('.app');
  if (app && /auto|scroll/.test(getComputedStyle(app).overflowY)) {
    app.scrollTop = v === 'end' ? app.scrollHeight : Math.max(0, v);
    return;
  }
  scrollTo(0, v === 'end' ? document.documentElement.scrollHeight : Math.max(0, v));
}, y);

// A breakdown that happens after the save loaded is news, so it gets a toast.
async function showBreakdownToast(page: Page, scroll: 'top' | 'end') {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));
  if (scroll === 'end') await scrollPhone(page, 'end');
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));
}

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Toast placement is checked on the phone');
  test.use({ viewport: { width: 393, height: 665 } });

  for (const scrolled of [false, true]) {
    test(`a notification toast shows at the top of the screen${scrolled ? ' under the stuck HUD' : ' before the page scrolls'}`, async ({ page }) => {
      await showBreakdownToast(page, scrolled ? 'end' : 'top');
      const toast = page.locator('.note-toast', { hasText: /breakdown/i });
      await expect(toast).toBeVisible();
      const t = await box(toast);
      expect(t.bottom, 'toast in the top quarter of the screen').toBeLessThan((await height(page)) / 3);
      const hud = await box(page.locator('.hud'));
      // Once the HUD is stuck at the top the toast hangs below it and leaves the tiles readable.
      if (hud.top <= 0) expect(t.top).toBeGreaterThanOrEqual(hud.bottom);
      await expectHealthy(page);
    });
  }

  // While the HUD scrolls up through the strip where the toast sits, the toast must never cover its tiles.
  test('a notification toast never covers the HUD while the page scrolls', async ({ page }) => {
    await showBreakdownToast(page, 'top');
    const toast = page.locator('.note-toast', { hasText: /breakdown/i });
    await expect(toast).toBeVisible();
    const hudTop = await page.evaluate(() => document.querySelector('.hud')!.getBoundingClientRect().top);
    // From the HUD sitting low on the screen, up to where it sticks at the top.
    for (const y of [0, hudTop - 300, hudTop - 200, hudTop - 150, hudTop - 100, hudTop - 50, hudTop, hudTop + 100]) {
      await scrollPhone(page, y);
      await page.waitForTimeout(120);
      const t = await box(toast), hud = await box(page.locator('.hud'));
      const overlap = Math.min(t.bottom, hud.bottom) - Math.max(t.top, hud.top);
      expect(overlap, `toast overlaps the HUD at scroll ${Math.round(y)}`).toBeLessThanOrEqual(0);
    }
  });

  test('an achievement toast shows right above the dock and the Print button', async ({ page }) => {
    await page.goto('/#debug');
    // Loading the research save unlocks a few achievements, so their toast shows.
    await loadStage(page, 'research');
    const toast = page.locator('.toast').first();
    await expect(toast).toBeVisible();
    const t = await box(toast);
    const dockTop = Math.min(...await page.locator('.dock > *').evaluateAll(els => els.map(e => e.getBoundingClientRect().top)));
    expect(t.bottom, 'clear of the dock and the Print button').toBeLessThanOrEqual(dockTop);
    expect(t.bottom, 'right above the dock, not mid-screen').toBeGreaterThan(dockTop - 24);
    await expectHealthy(page);
  });
});
