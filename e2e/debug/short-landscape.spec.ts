import { expect, type Page } from '@playwright/test';
import { seededRng } from '../../src/core/ctx';
import { createState } from '../../src/core/state';
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

const SHORT_LANDSCAPE = [
  ['Pad 7 (1067×620)', { width: 1067, height: 620 }],
  ['Pad 7 Chrome (1170×640)', { width: 1170, height: 640 }],
  ['Tablet (1180×700)', { width: 1180, height: 700 }],
] as const;

async function waitForLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

for (const lang of ['pl', 'en'] as const) {
  for (const [label, viewport] of SHORT_LANDSCAPE) {
    test(`sidebar, goal unlock and Sales fit on ${label} (${lang})`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'Landscape tablet checks run in the desktop project');
      await page.setViewportSize(viewport);
      await page.addInitScript(l => {
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: l, mute: true }));
      }, lang);
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));

      // Trigger Goal 2 completion -> "Goal 3 of 20" with the "just unlocked" note and Sales card visible.
      const state = { ...createState(), goal: 1, total: 35, sold: 30, inv: 5, zl: 100, trendT: 60 };
      await page.evaluate(s => window.__drk!.load(s), state);
      await expect(page.locator('.side .goal-unlock')).toBeVisible();
      await expect(page.locator('.workshop-sales')).toBeVisible();
      await waitForLayout(page);

      const m = await page.evaluate(() => {
        const vh = window.innerHeight;
        const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const pic = rect('.side .pic');
        const count = rect('.side .count');
        const pbtn = rect('.side > .pbtn');
        const goal = rect('.side .goal');
        const unlock = rect('.side .goal-unlock');
        const sales = rect('.workshop-sales');
        const hud = rect('.hud');
        const minHeightOf = (sel: string) =>
          Math.min(...Array.from(document.querySelectorAll(sel)).map(el => el.getBoundingClientRect().height));
        const minWidthOf = (sel: string) =>
          Math.min(...Array.from(document.querySelectorAll(sel)).map(el => el.getBoundingClientRect().width));
        return {
          vh,
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
          picWidth: pic.width,
          picInView: pic.top >= 0 && pic.bottom <= vh,
          countInView: count.top >= 0 && count.bottom <= vh,
          pbtnInView: pbtn.top >= 0 && pbtn.bottom <= vh,
          goalInView: goal.top >= 0 && goal.bottom <= vh,
          unlockInView: unlock.top >= 0 && unlock.bottom <= vh,
          salesBottom: sales.bottom,
          salesHeight: sales.height,
          hudHeight: hud.height,
          pbtnH: pbtn.height,
          tabH: minHeightOf('.hud .tab'),
          swatchH: minHeightOf('.workshop-sales .colors .sw button'),
          swatchW: minWidthOf('.workshop-sales .colors .sw button'),
          priceBtnH: minHeightOf('.workshop-sales .price-side button'),
          priceInputH: rect('.workshop-sales .price-form input').height,
          priceApplyH: rect('.workshop-sales .price-form button').height,
          settingsH: minHeightOf('.side .settings button'),
        };
      });

      expect(m.scrollW, 'no horizontal overflow').toBeLessThanOrEqual(m.clientW + 1);
      expect(m.picWidth, 'side picture shrinks into a compact thumbnail').toBeLessThanOrEqual(96);
      expect(m.picInView, 'picture visible without scrolling').toBe(true);
      expect(m.countInView, 'counter visible without scrolling').toBe(true);
      expect(m.pbtnInView, 'Print button visible without scrolling').toBe(true);
      expect(m.goalInView, 'goal card visible without scrolling').toBe(true);
      expect(m.unlockInView, 'goal unlock note visible without scrolling').toBe(true);
      expect(m.salesBottom, 'Sales card fits inside the viewport').toBeLessThanOrEqual(m.vh + 1);

      // Touch targets stay >= 44px on short landscape tablets.
      expect(m.pbtnH, 'Print button >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.tabH, 'HUD tabs >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.swatchH, 'colour swatch height >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.swatchW, 'colour swatch width >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.priceBtnH, 'price adjustment buttons >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.priceInputH, 'price input >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.priceApplyH, 'price Apply button >= 44px').toBeGreaterThanOrEqual(44);
      expect(m.settingsH, 'sidebar settings buttons >= 44px').toBeGreaterThanOrEqual(44);

      await expectHealthy(page);
    });
  }
}

test('1280×800 keeps full desktop sidebar while showing goal and Sales', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop/tablet viewport check');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  const state = { ...createState(), goal: 1, total: 35, sold: 30, inv: 5, zl: 100 };
  await page.evaluate(s => window.__drk!.load(s), state);
  await expect(page.locator('.side .goal')).toBeVisible();
  await expect(page.locator('.workshop-sales')).toBeVisible();
  await waitForLayout(page);

  const m = await page.evaluate(() => {
    const vh = window.innerHeight;
    const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    return {
      vh,
      picWidth: rect('.side .pic').width,
      picInView: rect('.side .pic').bottom <= vh,
      countInView: rect('.side .count').bottom <= vh,
      pbtnInView: rect('.side > .pbtn').bottom <= vh,
      goalInView: rect('.side .goal').bottom <= vh,
      salesBottom: rect('.workshop-sales').bottom,
    };
  });

  // 1280×800 must not trigger the short-landscape thumbnail mode (preserves desktop baseline).
  expect(m.picWidth).toBeGreaterThan(250);
  expect(m.picInView).toBe(true);
  expect(m.countInView).toBe(true);
  expect(m.pbtnInView).toBe(true);
  expect(m.goalInView).toBe(true);
  expect(m.salesBottom).toBeLessThanOrEqual(m.vh + 1);
  await expectHealthy(page);
});

test('desktop (>800px height) and portrait phone are unaffected', async ({ page, isMobile }) => {
  await page.goto('/#debug');
  await loadStage(page, 'workshop');
  await waitForLayout(page);

  if (isMobile) {
    await expect(page.locator('.dock')).toBeVisible();
    await expect(page.locator('.hud .tabs')).toBeHidden();
  } else {
    await page.setViewportSize({ width: 1280, height: 900 });
    await waitForLayout(page);
    const picWidth = await page.locator('.side .pic').evaluate(e => e.getBoundingClientRect().width);
    expect(picWidth).toBeGreaterThan(250);
  }
  await expectHealthy(page);
});

test('tapping the compact thumbnail on short landscape expands and collapses it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Landscape tablet check');
  await page.setViewportSize({ width: 1180, height: 700 });
  await page.goto('/#debug');
  await loadStage(page, 'garage');
  await waitForLayout(page);

  const pic = page.locator('.side .pic');
  const before = await pic.evaluate(e => e.getBoundingClientRect().width);
  expect(before).toBeLessThanOrEqual(96);

  await pic.locator('svg:not([hidden]):not(.inset)').click();
  await expect(page.locator('.side')).toHaveClass(/\bexpand\b/);
  const expanded = await pic.evaluate(e => e.getBoundingClientRect().width);
  expect(expanded).toBeGreaterThan(220);

  await pic.locator('svg:not([hidden]):not(.inset)').click();
  await expect(page.locator('.side')).not.toHaveClass(/\bexpand\b/);
  await expectHealthy(page);
});

test('short landscape workshop stays below CLS 0.02 during live play', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Landscape tablet check');
  await page.setViewportSize({ width: 1180, height: 700 });
  await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
  await page.clock.setFixedTime(new Date('2026-02-03T12:00:00Z'));
  await page.goto('/#debug');
  await loadStage(page, 'workshop');
  await expect(page.locator('.app')).toBeVisible();
  await waitForLayout(page);

  const cls = await page.evaluate(async () => {
    type ShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean };
    const shifts: { time: number; value: number }[] = [];
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries() as ShiftEntry[]) {
        if (!entry.hadRecentInput) shifts.push({ time: entry.startTime, value: entry.value });
      }
    });
    observer.observe({ type: 'layout-shift' });
    try {
      await new Promise<void>(resolve => setTimeout(resolve, 4000));
      for (const entry of observer.takeRecords() as ShiftEntry[]) {
        if (!entry.hadRecentInput) shifts.push({ time: entry.startTime, value: entry.value });
      }
    } finally {
      observer.disconnect();
    }
    let score = 0, session = 0, start = -Infinity, previous = -Infinity;
    for (const { time, value } of shifts) {
      if (time - previous >= 1000 || time - start >= 5000) { start = time; session = 0; }
      session += value;
      score = Math.max(score, session);
      previous = time;
    }
    return score;
  });

  expect(cls).toBeLessThan(0.02);
  await expectHealthy(page);
});
