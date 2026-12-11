import { expect, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';
import { expectHealthy, MIN_TAP, openSales, test } from '../helpers';

// #514: every filament swatch in the Sales dialog keeps its colour dot, name and trend badge inside the button, each in
// a place of its own, on the narrowest phone and on the short landscape tablet; the trend line never says when it ends.
const VIEWPORTS = [
  ['320 px phone', { width: 320, height: 640 }, true],
  ['short landscape tablet', { width: 1067, height: 620 }, false],
] as const;

type Box = { left: number; top: number; right: number; bottom: number };

async function measure(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  return page.locator('.sales-dialog .sales-colour .sw button').evaluateAll(els => els.map(el => {
    const box = (e: Element | null) => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const name = el.querySelector('.sw-name')!;
    return {
      button: box(el)!,
      dot: box(el.querySelector('.sw-dot'))!,
      name: box(name)!,
      bonus: box(el.querySelector('.sw-bonus')),
      nameClipped: name.scrollWidth > name.clientWidth + 1,
      check: el.querySelector('.sw-dot')!.textContent,
    };
  }));
}

const inside = (a: Box, b: Box) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
const apart = (a: Box, b: Box) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;

function expectClean(swatches: Awaited<ReturnType<typeof measure>>) {
  expect(swatches).toHaveLength(6);
  for (const [i, s] of swatches.entries()) {
    const w = s.button.right - s.button.left;
    const h = s.button.bottom - s.button.top;
    expect(w, `swatch ${i} width >= 44px`).toBeGreaterThanOrEqual(MIN_TAP);
    expect(h, `swatch ${i} height >= 44px`).toBeGreaterThanOrEqual(MIN_TAP);
    expect(inside(s.dot, s.button), `swatch ${i}: dot inside the swatch`).toBe(true);
    expect(inside(s.name, s.button), `swatch ${i}: name inside the swatch`).toBe(true);
    expect(s.nameClipped, `swatch ${i}: name not clipped`).toBe(false);
    expect(apart(s.dot, s.name), `swatch ${i}: dot and name apart`).toBe(true);
    if (s.bonus) {
      expect(inside(s.bonus, s.button), `swatch ${i}: trend badge inside the swatch`).toBe(true);
      expect(apart(s.bonus, s.dot), `swatch ${i}: trend badge and dot apart`).toBe(true);
      expect(apart(s.bonus, s.name), `swatch ${i}: trend badge and name apart`).toBe(true);
    }
  }
  // All swatches share one shape, so the row does not jump when the trend or the selection moves.
  const heights = new Set(swatches.map(s => Math.round(s.button.bottom - s.button.top)));
  expect(heights.size, 'every swatch has the same height').toBe(1);
}

for (const lang of ['pl', 'en'] as const) {
  for (const [label, viewport, phone] of VIEWPORTS) {
    test(`colour swatches keep dot, name, check and trend badge apart on the ${label} (${lang})`, async ({ page, isMobile }) => {
      test.skip(isMobile !== phone, phone ? 'Phone check runs in the mobile project' : 'Tablet check runs in the desktop project');
      await page.setViewportSize(viewport);
      await page.addInitScript(l => {
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
      }, lang);
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      // Colour trends are on from goal 3; white is in use and red is trending.
      await page.evaluate(s => window.__drk!.load(s), { ...createState(), goal: 2, total: 200, sold: 150, inv: 5, zl: 500, col: 0, trend: 2, trendT: 75 });
      await openSales(page);

      const before = await measure(page);
      expect(before.filter(s => s.bonus)).toHaveLength(1);
      expect(before[2].bonus, 'the trending swatch carries the badge').not.toBeNull();
      expect(before[0].check).toBe('✓');
      expectClean(before);

      // Switch to the trending colour: check mark, ring and badge now share one swatch.
      await page.locator('.sales-dialog .sales-colour .sw button').nth(2).click();
      await expect(page.locator('.sales-dialog .sales-colour .sw button').nth(2)).toHaveAttribute('aria-pressed', 'true');
      const after = await measure(page);
      expect(after[2].check).toBe('✓');
      expectClean(after);

      const scroll = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      expect(scroll.w, 'no horizontal overflow').toBeLessThanOrEqual(scroll.cw + 1);
      // No spoilers: the colour block never says how long the trend lasts.
      await expect(page.locator('.sales-dialog .sales-colour')).not.toContainText(/\d+\s*(s|sek|min|h)\b/);
      await expectHealthy(page);
    });
  }
}
