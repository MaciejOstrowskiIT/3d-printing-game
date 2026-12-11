import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { expectHealthy, openNotifications, test } from '../helpers';

/** 44 px tap targets; layout can land a hair under it (43.99997 px) through sub-pixel rounding. */
const TAP = 44;
const SUBPIXEL = 0.01;

const ORDER = { n: 10, got: 0, time: 100, left: 100, offer: 0, acc: false, c: 0, pay: 120 };

async function showOrderToast(page: Page, locale: 'en-US' | 'pl-PL') {
  const lang = locale.startsWith('pl') ? 'pl' : 'en';
  await page.addInitScript(l => {
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
  }, lang);
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, ord: ORDER }));
}

test.describe('phone notification links', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone layout is checked on mobile');

  for (const width of [360, 393]) {
    for (const locale of ['en-US', 'pl-PL'] as const) {
      test.describe(`${width} px, ${locale}`, () => {
        test.use({ viewport: { width, height: 665 }, locale });

        test('toast with link fits above the dock without truncating its label, and inbox row + clear stay 44 px and separate', async ({ page }, testInfo) => {
          await showOrderToast(page, locale);
          const toast = page.locator('.note-toast').first();
          await expect(toast).toBeVisible();
          const go = toast.locator('.note-toast-go');
          await expect(go).toBeVisible();

          const metrics = await page.evaluate(() => {
            const t = document.querySelector('.note-toast')!;
            const g = t.querySelector('.note-toast-go')!;
            const dockTop = Math.min(...[...document.querySelectorAll('.dock > *')].map(e => e.getBoundingClientRect().top));
            const tr = t.getBoundingClientRect();
            const gr = g.getBoundingClientRect();
            return {
              toastHeight: tr.height,
              toastBottom: tr.bottom,
              dockTop,
              goTruncated: g.scrollWidth > g.clientWidth + 1,
              goInsideToast: gr.left >= tr.left - 0.5 && gr.right <= tr.right + 0.5,
              pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            };
          });

          expect(metrics.toastHeight).toBeGreaterThanOrEqual(TAP - SUBPIXEL);
          expect(metrics.toastBottom).toBeLessThanOrEqual(metrics.dockTop);
          expect(metrics.goTruncated).toBe(false);
          expect(metrics.goInsideToast).toBe(true);
          expect(metrics.pageOverflow).toBe(false);

          if (width === 393 && locale === 'en-US') {
            const shot = await page.screenshot({ path: testInfo.outputPath('toast-with-link-phone.png') });
            await testInfo.attach('toast-with-link-phone', { body: shot, contentType: 'image/png' });
          }

          // Open inbox panel and check 44 px tap targets and separation between .notif-go and .notif-clear.
          await page.evaluate(() => {
            const hud = document.querySelector('.hud')!;
            const app = document.querySelector<HTMLElement>('.app');
            if (app && /auto|scroll/.test(getComputedStyle(app).overflowY)) {
              app.scrollTop += hud.getBoundingClientRect().top - app.getBoundingClientRect().top;
              return;
            }
            window.scrollTo(0, hud.getBoundingClientRect().top + window.scrollY);
          });
          await openNotifications(page);
          const row = page.locator('.notif-list li').first();
          const goBtn = row.locator('button.notif-go');
          const clearBtn = row.locator('button.notif-clear');
          await expect(goBtn).toBeVisible();
          await expect(clearBtn).toBeVisible();

          const rowMetrics = await row.evaluate(li => {
            const g = li.querySelector('button.notif-go')!.getBoundingClientRect();
            const c = li.querySelector('button.notif-clear')!.getBoundingClientRect();
            return {
              goHeight: g.height,
              clearWidth: c.width,
              clearHeight: c.height,
              gap: c.left - g.right,
            };
          });
          expect(rowMetrics.goHeight).toBeGreaterThanOrEqual(TAP - SUBPIXEL);
          expect(rowMetrics.clearWidth).toBeGreaterThanOrEqual(TAP - SUBPIXEL);
          expect(rowMetrics.clearHeight).toBeGreaterThanOrEqual(TAP - SUBPIXEL);
          expect(rowMetrics.gap).toBeGreaterThanOrEqual(0);

          await expectHealthy(page);
        });
      });
    }
  }

  for (const theme of ['light', 'dark'] as const) {
    test(`toast and inbox link contrast pass WCAG AA in ${theme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await showOrderToast(page, 'en-US');
      await expect(page.locator('.note-toast .note-toast-go')).toBeVisible();
      const toastAxe = await new AxeBuilder({ page })
        .include('.note-toasts')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(toastAxe.violations).toEqual([]);

      await page.evaluate(() => {
        const hud = document.querySelector('.hud')!;
        const app = document.querySelector<HTMLElement>('.app');
        if (app && /auto|scroll/.test(getComputedStyle(app).overflowY)) {
          app.scrollTop += hud.getBoundingClientRect().top - app.getBoundingClientRect().top;
          return;
        }
        window.scrollTo(0, hud.getBoundingClientRect().top + window.scrollY);
      });
      await openNotifications(page);
      const panelAxe = await new AxeBuilder({ page })
        .include('.hud-pop.pop-notif')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(panelAxe.violations).toEqual([]);
    });
  }
});
