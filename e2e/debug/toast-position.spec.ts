import { expect, type Locator, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// #316: on a phone the HUD only reaches the top of the screen once the page scrolls, and toasts used to pop up in the
// middle of the screen. Notification toasts belong at the top, achievement toasts right above the dock.

const box = (l: Locator) => l.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
const height = (page: Page) => page.evaluate(() => innerHeight);

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Toast placement is checked on the phone');
  test.use({ viewport: { width: 393, height: 665 } });

  for (const scroll of ['top', 'mid', 'stuck'] as const) {
    test(`a notification toast stays clear of the HUD (${scroll})`, async ({ page }) => {
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));
      if (scroll === 'mid') {
        const hudTop = (await box(page.locator('.hud'))).top;
        if (hudTop > 2) await page.evaluate(y => scrollTo(0, y), Math.round(hudTop / 2));
      } else if (scroll === 'stuck') {
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      }
      // A breakdown that happens after the save loaded is news, so it gets a toast.
      await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));
      const toast = page.locator('.note-toast', { hasText: /breakdown/i });
      await expect(toast).toBeVisible();
      const t = await box(toast);
      const hud = await box(page.locator('.hud'));
      expect(t.top, 'toast sits below the HUD without covering chips').toBeGreaterThanOrEqual(hud.bottom);
      if (hud.top <= 0) expect(t.bottom, 'toast in the top third once HUD is stuck').toBeLessThan((await height(page)) / 3);
      await expectHealthy(page);
    });
  }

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
