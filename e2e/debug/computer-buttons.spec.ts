import { expect, type Locator, type Page } from '@playwright/test';
import { loadStage } from '../fixtures';
import { expectHealthy, test, MIN_TAP } from '../helpers';

const LANGS = [
  { lang: 'pl', locale: 'pl-PL' },
  { lang: 'en', locale: 'en-US' },
] as const;

async function waitForLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

async function measureComputerButtons(page: Page) {
  return page.evaluate(() => {
    const cells = [...document.querySelectorAll<HTMLElement>('.comp .cell')].filter(c => c.querySelector('.pts'));
    return {
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cells: cells.map(cell => {
        const cr = cell.getBoundingClientRect();
        const buttons = [...cell.querySelectorAll<HTMLButtonElement>('.pts button')].map(b => {
          const r = b.getBoundingClientRect();
          return {
            text: b.textContent?.trim() ?? '',
            left: r.left,
            right: r.right,
            top: r.top,
            width: r.width,
            height: r.height,
            textOverflow: b.scrollWidth - b.clientWidth,
            disabled: b.disabled,
          };
        });
        return { left: cr.left, right: cr.right, width: cr.width, buttons };
      }),
    };
  });
}

async function computerButtonRects(card: Locator) {
  return card.evaluate(el => {
    // Clicks can scroll the phone app or the desktop page to bring a button into view.
    const scrollTop = window.scrollY + (el.closest('.app')?.scrollTop ?? 0);
    return [...el.querySelectorAll('.comp .pts button')].map(button => {
      const { left, top, width, height } = button.getBoundingClientRect();
      return { x: left + window.scrollX, y: top + scrollTop, width, height };
    });
  });
}

async function spendPointsAndCheckButtons(page: Page, card: Locator) {
  const buttons = card.locator('.comp .pts button');
  const before = await computerButtonRects(card);
  expect(before).toHaveLength(4);
  for (const clicked of [0, 3]) {
    await buttons.nth(clicked).click();
    await waitForLayout(page);
    const after = await computerButtonRects(card);
    expect(after).toHaveLength(before.length);
    for (const [i, rect] of before.entries()) {
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(after[i][key] - rect[key]), `button ${i + 1} ${key} after clicking button ${clicked + 1}`)
          .toBeLessThanOrEqual(1);
      }
    }
  }
  for (let i = 0; i < before.length; i++) await expect(buttons.nth(i)).toBeDisabled();
}

for (const { lang, locale } of LANGS) {
  test.describe(`Computer upgrade buttons (${lang})`, () => {
    test.use({ locale });

    test('desktop buttons are >= 44 px tall, span >= 80% of the cell, stay stable when spending points, and fit text/UI scales', async ({ page, isMobile }) => {
      test.skip(isMobile, 'Desktop viewport check');
      await page.addInitScript(l => {
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
      }, lang);

      await page.setViewportSize({ width: 1163, height: 728 });
      await page.goto('/#debug');
      await loadStage(page, 'research');
      await page.evaluate(() => {
        const s = window.__drk!.state();
        window.__drk!.load({ ...s, tab: 'r', rep: s.rep + 5 });
      });
      await expect(page.locator('.comp .pts button')).toHaveCount(4);
      await waitForLayout(page);

      for (const viewport of [
        { width: 1163, height: 728 },
        { width: 1280, height: 800 },
      ]) {
        await page.setViewportSize(viewport);
        await waitForLayout(page);
        const m = await measureComputerButtons(page);
        expect(m.docOverflow, `no horizontal overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(1);
        expect(m.cells).toHaveLength(2);
        for (const cell of m.cells) {
          expect(cell.buttons).toHaveLength(2);
          const [b1, b2] = cell.buttons;
          expect(b1.height, `+1 height at ${viewport.width}`).toBeGreaterThanOrEqual(MIN_TAP);
          expect(b2.height, `all height at ${viewport.width}`).toBeGreaterThanOrEqual(MIN_TAP);
          expect(Math.abs(b1.top - b2.top), `same row at ${viewport.width}`).toBeLessThanOrEqual(1);
          expect(b2.right - b1.left, `pair span >= 80% of cell at ${viewport.width}`).toBeGreaterThanOrEqual(cell.width * 0.8);
          expect(b1.width + b2.width, `sum of button widths >= 80% of cell at ${viewport.width}`).toBeGreaterThanOrEqual(cell.width * 0.8);
          for (const b of cell.buttons) {
            expect(b.left, 'button inside cell left').toBeGreaterThanOrEqual(cell.left - 1);
            expect(b.right, 'button inside cell right').toBeLessThanOrEqual(cell.right + 1);
            expect(b.textOverflow, `no text clipping on "${b.text}"`).toBeLessThanOrEqual(1);
          }
        }
      }

      // Spending points keeps the Computer card height stable with CLS < 0.02.
      await page.setViewportSize({ width: 1163, height: 728 });
      await waitForLayout(page);
      const card = page.locator('.card:has(.comp)').first();
      const heightBefore = await card.evaluate(el => el.getBoundingClientRect().height);
      await page.evaluate(() => {
        (window as unknown as { __shifts: number }).__shifts = 0;
        const obs = new PerformanceObserver(list => {
          for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
            if (!entry.hadRecentInput) (window as unknown as { __shifts: number }).__shifts += entry.value;
          }
        });
        obs.observe({ type: 'layout-shift' });
        (window as unknown as { __shiftObs: PerformanceObserver }).__shiftObs = obs;
      });

      await spendPointsAndCheckButtons(page, card);

      const heightAfter = await card.evaluate(el => el.getBoundingClientRect().height);
      const cls = await page.evaluate(() => {
        const w = window as unknown as { __shifts: number; __shiftObs: PerformanceObserver };
        for (const entry of w.__shiftObs.takeRecords() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) w.__shifts += entry.value;
        }
        w.__shiftObs.disconnect();
        return w.__shifts;
      });
      expect(Math.abs(heightAfter - heightBefore), 'card height stays stable while spending points').toBeLessThanOrEqual(1);
      expect(cls, 'CLS stays below 0.02').toBeLessThan(0.02);

      // Check text scales (100-130%) and UI scales (70-120%) at 1163x728.
      for (const textScale of [100, 115, 130] as const) {
        await page.evaluate(ts => {
          document.documentElement.dataset.textScale = String(ts);
          delete document.documentElement.dataset.uiScale;
          document.documentElement.style.removeProperty('--ui-scale');
        }, textScale);
        await waitForLayout(page);
        const m = await measureComputerButtons(page);
        expect(m.docOverflow, `no overflow at textScale ${textScale}`).toBeLessThanOrEqual(1);
        for (const cell of m.cells) {
          for (const b of cell.buttons) {
            expect(b.height, `height >= 44 at textScale ${textScale}`).toBeGreaterThanOrEqual(MIN_TAP);
            expect(b.right, `fits inside cell at textScale ${textScale}`).toBeLessThanOrEqual(cell.right + 1);
            expect(b.textOverflow, `no text clipping at textScale ${textScale}`).toBeLessThanOrEqual(1);
          }
        }
      }

      await page.evaluate(() => { document.documentElement.dataset.textScale = '100'; });
      for (const uiScale of [70, 100, 120] as const) {
        await page.evaluate(us => {
          if (us === 100) {
            delete document.documentElement.dataset.uiScale;
            document.documentElement.style.removeProperty('--ui-scale');
          } else {
            document.documentElement.dataset.uiScale = String(us);
            document.documentElement.style.setProperty('--ui-scale', String(us / 100));
          }
        }, uiScale);
        await waitForLayout(page);
        const m = await measureComputerButtons(page);
        expect(m.docOverflow, `no overflow at uiScale ${uiScale}%`).toBeLessThanOrEqual(1);
        for (const cell of m.cells) {
          for (const b of cell.buttons) {
            expect(b.right, `fits inside cell at uiScale ${uiScale}%`).toBeLessThanOrEqual(cell.right + 1);
            expect(b.textOverflow, `no text clipping at uiScale ${uiScale}%`).toBeLessThanOrEqual(1);
          }
        }
      }

      await expectHealthy(page);
    });

    test('phone compact layout stays unchanged, keeps focus order, and has no overflow at 360 px', async ({ page, isMobile }) => {
      test.skip(!isMobile, 'Phone viewport check');
      await page.addInitScript(l => {
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
      }, lang);

      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/#debug');
      await loadStage(page, 'research');
      await waitForLayout(page);

      // Compact .comp-card starts collapsed when there are no free points.
      const card = page.locator('.comp-card');
      await expect(card).toBeVisible();
      await expect(card.locator('.comp')).toHaveCount(0);

      // Giving free points reveals the "points to spend" button; clicking it opens .comp and focuses the first .pts button.
      await page.evaluate(() => {
        const s = window.__drk!.state();
        window.__drk!.load({ ...s, tab: 'r', rep: s.rep + 5 });
      });
      const ptsBtn = card.locator('.comp-pts');
      await expect(ptsBtn).toBeVisible();
      await ptsBtn.click();
      await expect(card.locator('.comp .pts button')).toHaveCount(4);
      await waitForLayout(page);

      const firstFocused = await page.evaluate(() => document.activeElement === document.querySelector('.comp .pts button'));
      expect(firstFocused, 'first .pts button receives focus when opened from points to spend').toBe(true);

      const m100 = await measureComputerButtons(page);
      expect(m100.docOverflow, 'no overflow at 360 px').toBeLessThanOrEqual(1);
      for (const cell of m100.cells) {
        for (const b of cell.buttons) {
          expect(b.height, 'phone button height >= 44').toBeGreaterThanOrEqual(MIN_TAP);
          expect(b.right, 'phone button fits inside cell').toBeLessThanOrEqual(cell.right + 1);
          expect(b.textOverflow, `no text clipping on "${b.text}" at 360 px`).toBeLessThanOrEqual(1);
        }
      }

      // Spending points keeps the expanded card and its button rectangles stable.
      const heightBefore = await card.evaluate(el => el.getBoundingClientRect().height);
      await spendPointsAndCheckButtons(page, card);
      const heightAfter = await card.evaluate(el => el.getBoundingClientRect().height);
      expect(Math.abs(heightAfter - heightBefore), 'phone card height stays stable while spending points').toBeLessThanOrEqual(1);

      // Check text scale 100-130% and UI scale 70-120% at 360 px.
      for (const textScale of [100, 115, 130] as const) {
        await page.evaluate(ts => {
          document.documentElement.dataset.textScale = String(ts);
          delete document.documentElement.dataset.uiScale;
          document.documentElement.style.removeProperty('--ui-scale');
        }, textScale);
        await waitForLayout(page);
        const m = await measureComputerButtons(page);
        expect(m.docOverflow, `no overflow at 360 px textScale ${textScale}`).toBeLessThanOrEqual(1);
        for (const cell of m.cells) {
          for (const b of cell.buttons) {
            expect(b.right, `fits inside cell at 360 px textScale ${textScale}`).toBeLessThanOrEqual(cell.right + 1);
          }
        }
      }

      await page.evaluate(() => { document.documentElement.dataset.textScale = '100'; });
      for (const uiScale of [70, 100, 120] as const) {
        await page.evaluate(us => {
          if (us === 100) {
            delete document.documentElement.dataset.uiScale;
            document.documentElement.style.removeProperty('--ui-scale');
          } else {
            document.documentElement.dataset.uiScale = String(us);
            document.documentElement.style.setProperty('--ui-scale', String(us / 100));
          }
        }, uiScale);
        await waitForLayout(page);
        const m = await measureComputerButtons(page);
        expect(m.docOverflow, `no overflow at 360 px uiScale ${uiScale}%`).toBeLessThanOrEqual(1);
      }

      await expectHealthy(page);
    });
  });
}
