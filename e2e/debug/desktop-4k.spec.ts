import { expect, type Page } from '@playwright/test';
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

const desktop4k = { width: 3840, height: 2160 };

async function openGame(page: Page, scale: number) {
  await page.addInitScript(s => {
    localStorage.setItem('drukarnia-ui-scale', String(s));
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
  }, scale);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#debug');
}

test.describe('wide desktop layout', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop viewport checks');

  for (const scale of [100, 175]) {
    test(`4K frame, sidebar and cards at ${scale}% UI scale`, async ({ page }) => {
      await page.setViewportSize(desktop4k);
      await openGame(page, scale);
      await loadStage(page, 'research');
      await page.evaluate(() => {
        const debug = window.__drk!;
        debug.advanceBot!(0);
        const s = debug.state();
        debug.load({
          ...s, tab: 'w', qOn: true, qLvl: 1, meta: { ...s.meta, patents: 1, earned: 1 },
          ach: [], auto: Math.max(s.auto, 20), mdl: 'fig', fleet: {}, fil: 1e6,
          ord: { n: 20, got: 15, time: 90, left: 60, offer: 0, acc: true, c: 2, pay: 500 },
        });
      });
      const orders = page.locator('.orders-card');
      const rows = orders.locator('.ord-row');
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).not.toHaveClass(/empty/);
      const before = await orders.boundingBox();
      const columns = await rows.evaluateAll(elements => elements.map(el => {
        const { top, right, left, height } = el.getBoundingClientRect();
        return { top, right, left, height };
      }));
      expect(columns[1].top).toBe(columns[0].top);
      expect(columns[1].height).toBe(columns[0].height);
      expect(columns[1].left).toBe(columns[0].right);

      await page.evaluate(() => window.__drk!.step(5));
      await expect(rows.first()).toHaveClass(/empty/);
      expect(await orders.boundingBox()).toEqual(before);
      const toast = page.locator('.toasts');
      await expect(toast).toBeVisible();

      // The fixed overlays and the sidebar are measured in viewport pixels.
      const bounds = await page.locator('.app').evaluate(app => {
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const style = getComputedStyle(app);
        return {
          borders: [style.borderInlineStartStyle, style.borderInlineEndStyle],
          toastGap: app.getBoundingClientRect().right - rect('.toasts').right,
          // #458: the badge sits in the right end of the sidebar's brand card, clear of the HUD tabs.
          badgeInBrand: (() => { const b = rect('.alpha-badge'), c = rect('.side .brand'); return b.left >= c.left - 1 && b.right <= c.right + 1 && b.top >= c.top - 1 && b.bottom <= c.bottom + 1; })(),
          sideBottom: rect('.side').bottom,
          settingsGap: rect('.side').bottom - rect('.side .settings').bottom,
          journalGap: rect('.side .settings').top - rect('.side-journal').bottom,
          // The log holds 5 entries at most: the card hugs them instead of stretching down to Settings.
          journalSlack: rect('.side-journal').bottom - rect('.side-journal .log li:last-child').bottom,
          journalClip: rect('.side-journal .log').bottom - rect('.side-journal').bottom,
          overflowY: getComputedStyle(document.querySelector('.side-journal .log')!).overflowY,
          pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      });
      const zoom = scale / 100;
      expect(bounds.borders).toEqual(['solid', 'solid']);
      expect(Math.abs(bounds.toastGap - 16 * zoom)).toBeLessThanOrEqual(1);
      expect(bounds.badgeInBrand).toBe(true);
      expect(Math.abs(bounds.sideBottom - desktop4k.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(bounds.settingsGap - 14 * zoom)).toBeLessThanOrEqual(1);
      expect(bounds.journalGap).toBeGreaterThanOrEqual(10 * zoom - 1);
      expect(bounds.journalSlack).toBeLessThanOrEqual(10 * zoom + 1);
      expect(bounds.journalClip).toBeLessThanOrEqual(1);
      expect(bounds.overflowY).toBe('auto');
      expect(bounds.pageOverflow).toBe(false);

      await page.locator('.tabR').click();
      const machines = page.locator('.research-machines > .card');
      await expect(machines).toHaveCount(3);
      const cards = await machines.evaluateAll(elements => elements.map(el => {
        const { top, left, bottom, width } = el.getBoundingClientRect();
        return { top, left, bottom, width };
      }));
      expect(cards.map(card => card.top)).toEqual(Array(3).fill(cards[0].top));
      expect(cards[2].left).toBeGreaterThan(cards[1].left);
      expect(cards[1].left).toBeGreaterThan(cards[0].left);
      expect(Math.max(...cards.map(card => card.width)) - Math.min(...cards.map(card => card.width))).toBeLessThan(1);
      const patents = page.locator('.research-wide > .card', { has: page.locator('.pat-list') });
      const patentsBox = (await patents.boundingBox())!;
      expect(patentsBox.y).toBeGreaterThan(Math.max(...cards.map(card => card.bottom)));
      expect(patentsBox.width).toBeLessThan((await page.locator('.tree-card').boundingBox())!.width);
      await expectHealthy(page);
    });
  }

  test('orders split at 1740 px and staging chrome follows the frame at 1440p', async ({ page }) => {
    await page.setViewportSize({ width: 1740, height: 1440 });
    await page.goto('/staging/#debug');
    await loadStage(page, 'workshop');
    const orders = page.locator('.orders-card .ord-row');
    expect((await orders.first().boundingBox())!.y).toBe((await orders.last().boundingBox())!.y);
    const footer = (await page.locator('.side .settings').boundingBox())!;
    expect(footer.y + footer.height).toBe(1440 - 14);

    await page.setViewportSize({ width: 2560, height: 1440 });
    const app = (await page.locator('.app').boundingBox())!;
    const tag = (await page.locator('.staging-tag').boundingBox())!;
    const bar = (await page.locator('.staging-bar').boundingBox())!;
    expect(app.x).toBeGreaterThan(0);
    expect(Math.abs(tag.x - app.x - 8)).toBeLessThanOrEqual(1);
    expect(Math.abs(bar.x - app.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(bar.width - app.width)).toBeLessThanOrEqual(1);
  });

  test('175% fits HUD popover, research connectors and Settings on 1080p', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openGame(page, 160);
    await loadStage(page, 'research');
    await page.locator('.side .settings').getByRole('button', { name: 'Settings', exact: true }).click();
    const modal = page.locator('.settings-dialog[open] .modal-box');
    const slider = modal.getByRole('slider', { name: 'UI scale' });
    await expect(slider).toHaveAttribute('max', '175');
    await expect(slider).toHaveValue('160');
    await slider.focus();
    await slider.press('End');
    await expect(slider).toHaveValue('175');
    await expect(page.locator('html')).toHaveAttribute('data-ui-scale', '175');
    const box = (await modal.boundingBox())!;
    expect(box.x).toBeGreaterThan(0);
    expect(box.y).toBeGreaterThan(0);
    expect(box.x + box.width).toBeLessThan(1920);
    expect(box.y + box.height).toBeLessThanOrEqual(1080);
    await page.keyboard.press('Escape');

    await page.evaluate(() => {
      const debug = window.__drk!;
      const log = Array.from({ length: 20 }, () => ({ k: 'qBought', a: [] }));
      debug.load({ ...debug.state(), log });
    });
    const log = page.locator('.side-journal .log');
    await expect(log.locator('li')).toHaveCount(20);
    const journal = await log.evaluate(el => {
      el.scrollTop = el.scrollHeight;
      return {
        scrolled: el.scrollTop,
        cardBottom: el.closest('.side-journal')!.getBoundingClientRect().bottom,
        logBottom: el.getBoundingClientRect().bottom,
      };
    });
    expect(journal.scrolled).toBeGreaterThan(0);
    expect(journal.logBottom).toBeLessThanOrEqual(journal.cardBottom);
    const footer = (await page.locator('.side .settings').boundingBox())!;
    expect(Math.abs(footer.y + footer.height - (1080 - 14 * 1.75))).toBeLessThanOrEqual(1);

    const chip = page.locator('[data-pop="fil"]');
    await chip.click();
    const pop = page.locator('.hud-pop.pop-fil');
    await expect(pop).toBeVisible();
    const popBox = (await pop.boundingBox())!;
    expect(popBox.x + popBox.width).toBeLessThanOrEqual(1920);
    expect(popBox.y + popBox.height).toBeLessThanOrEqual(1080);
    expect(Math.abs(popBox.x - (await chip.boundingBox())!.x)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');

    const tree = page.locator('.tree');
    const svg = page.locator('.tree > svg');
    await expect(svg.locator('path').first()).toBeAttached();
    const treeBox = (await tree.boundingBox())!;
    const svgBox = (await svg.boundingBox())!;
    expect(Math.abs(treeBox.width - svgBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(treeBox.height - svgBox.height)).toBeLessThanOrEqual(1);
    await expectHealthy(page);
  });

  test('tutorial spotlight follows its target at 175%', async ({ page }) => {
    await page.setViewportSize(desktop4k);
    await openGame(page, 175);
    await page.locator('.tut-offer .pbtn').click();
    const target = page.locator('.side > .pbtn');
    const spotlight = page.locator('.tut-spot');
    await expect(spotlight).toBeVisible();
    await expect.poll(async () => {
      const t = (await target.boundingBox())!;
      const s = (await spotlight.boundingBox())!;
      const pad = 6 * 1.75;
      return Math.max(
        Math.abs(t.x - pad - s.x), Math.abs(t.y - pad - s.y),
        Math.abs(t.width + 2 * pad - s.width), Math.abs(t.height + 2 * pad - s.height),
      );
    }).toBeLessThanOrEqual(2);
    await expectHealthy(page);
  });
});

test('phone applies 120% with a saved desktop preference of 175%', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone viewport check');
  await openGame(page, 175);
  await loadStage(page, 'workshop');
  await page.locator('.dock .menu-btn').click();
  await page.locator('.menu-sheet').getByRole('button', { name: 'Settings' }).click();
  const slider = page.getByRole('slider', { name: 'UI scale' });
  await expect(slider).toHaveAttribute('max', '120');
  await expect(slider).toHaveValue('120');
  await expect(page.locator('html')).toHaveAttribute('data-ui-scale', '120');
  expect(await page.evaluate(() => localStorage.getItem('drukarnia-ui-scale'))).toBe('175');
});
