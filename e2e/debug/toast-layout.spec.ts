import { expect, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import type { NoteTarget } from '../../src/ui/noteTargets';
import { expectHealthy, test, MIN_TAP } from '../helpers';

// #460: every target toast must leave at least 55% of the toast width to the message text,
// keep its action pill <= 40% of the toast width, preserve 44 px touch targets, and cause no CLS.

const TARGETS: NoteTarget[] = [
  'orders', 'filament', 'repair', 'market', 'story', 'power', 'achievements',
  'sales', 'printers', 'marketing', 'research', 'racks', 'space', 'surveys',
];

const SAMPLE_COPY = {
  pl: { title: 'Odblokowano: Drzewko rozwoju', body: 'Zakładka Rozwój — pierwsze ulepszenia' },
  en: { title: 'Unlocked: Research tree', body: 'Research tab — first upgrades' },
} as const;

async function checkAllTargetToasts(page: Page, locale: 'pl-PL' | 'en-US') {
  const lang = locale.startsWith('pl') ? 'pl' : 'en';
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(l => {
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
  }, lang);
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.pushNote && window.__drk?.clearNotes));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));

  await page.evaluate(() => {
    (window as unknown as { __cls?: number }).__cls = 0;
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
        if (!shift.hadRecentInput) (window as unknown as { __cls: number }).__cls += shift.value ?? 0;
      }
    }).observe({ type: 'layout-shift', buffered: false });
  });

  const copy = SAMPLE_COPY[lang];
  for (const target of TARGETS) {
    await page.evaluate(({ t, title, body }) => {
      window.__drk!.clearNotes!();
      window.__drk!.pushNote!({ icon: '🔓', title, body, target: t });
    }, { t: target, title: copy.title, body: copy.body });

    const toast = page.locator('.note-toast').first();
    await expect(toast.locator('.note-toast-go')).toBeVisible();

    const m = await toast.evaluate(el => {
      const tr = el.getBoundingClientRect();
      const text = el.querySelector('.note-toast-text')!.getBoundingClientRect();
      const pillEl = el.querySelector('.note-toast-go')!;
      const pill = pillEl.getBoundingClientRect();
      const open = el.querySelector('.note-toast-open')!.getBoundingClientRect();
      const dismiss = el.querySelector('.note-toast-dismiss')!.getBoundingClientRect();
      return {
        textShare: text.width / tr.width,
        pillShare: pill.width / tr.width,
        pillTruncated: pillEl.scrollWidth > pillEl.clientWidth + 1,
        pillInsideToast: pill.left >= tr.left - 0.5 && pill.right <= tr.right + 0.5,
        openHeight: open.height,
        dismissWidth: dismiss.width,
        dismissHeight: dismiss.height,
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });

    expect(m.textShare, `${target} (${lang}) text box share of toast width`).toBeGreaterThanOrEqual(0.55);
    expect(m.pillShare, `${target} (${lang}) pill share of toast width`).toBeLessThanOrEqual(0.40);
    expect(m.pillTruncated, `${target} (${lang}) pill must not truncate`).toBe(false);
    expect(m.pillInsideToast, `${target} (${lang}) pill must stay inside toast`).toBe(true);
    expect(m.openHeight, `${target} (${lang}) toast open target >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
    expect(m.dismissWidth, `${target} (${lang}) dismiss width >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
    expect(m.dismissHeight, `${target} (${lang}) dismiss height >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
    expect(m.pageOverflow, `${target} (${lang}) must not overflow viewport`).toBe(false);
  }

  const cls = await page.evaluate(() => (window as unknown as { __cls?: number }).__cls ?? 0);
  expect(cls, 'toasts must not shift page layout (CLS < 0.02)').toBeLessThan(0.02);
  await expectHealthy(page);
}

test.describe('desktop toast layout (1163x728)', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop viewport check');

  for (const locale of ['pl-PL', 'en-US'] as const) {
    test.describe(locale, () => {
      test.use({ viewport: { width: 1163, height: 728 }, locale });
      test('every target toast gives >= 55% width to text and <= 40% to the pill', async ({ page }) => {
        await checkAllTargetToasts(page, locale);
      });
    });
  }
});

test.describe('phone toast layout (360 and 390 px)', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone viewport check');

  for (const viewport of [{ width: 360, height: 665 }, { width: 390, height: 844 }] as const) {
    for (const locale of ['pl-PL', 'en-US'] as const) {
      test.describe(`${viewport.width}px ${locale}`, () => {
        test.use({ viewport, locale });
        test('every target toast gives >= 55% width to text and <= 40% to the pill', async ({ page }) => {
          await checkAllTargetToasts(page, locale);
        });
      });
    }
  }
});
