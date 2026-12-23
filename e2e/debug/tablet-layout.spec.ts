import { expect, type Page } from '@playwright/test';
import { loadStage, type Stage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

async function openAt(page: Page, stage: Stage, prefs: { lang: 'pl' | 'en'; textScale?: number }) {
  await page.addInitScript(p => {
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: p.lang, textScale: p.textScale ?? 100, mute: true }));
  }, prefs);
  await page.goto('/#debug');
  await loadStage(page, stage);
  await expect(page.locator('.app')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test.describe('tablet layout (#457)', () => {
  test.skip(({ isMobile }) => isMobile, 'Viewport sizes are set explicitly per tablet case');

  for (const lang of ['pl', 'en'] as const) {
    for (const textScale of [100, 130] as const) {
      test(`HUD tabs never truncate across 821–1920px (${lang.toUpperCase()}, ${textScale}% text scale)`, async ({ page }) => {
        const widths = [821, 834, 900, 1024, 1080, 1280, 1920];
        await page.setViewportSize({ width: 834, height: 1194 });
        await openAt(page, 'research', { lang, textScale });

        // First pass: with ready-count badge on Research and alert badge on Workshop (while on Research tab).
        await page.evaluate(() => {
          const s = window.__drk!.state();
          window.__drk!.load({ ...s, tab: 'r', brk: 1, ops: Math.max(s.ops, 50_000), zl: Math.max(s.zl, 1e6) });
        });
        await expect(page.locator('.hud .tab.tabR .dot')).toBeVisible();

        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
          const tabs = await page.locator('.hud .tab:visible').evaluateAll(els =>
            els.map(el => ({
              cls: el.className,
              text: el.textContent?.trim() ?? '',
              clientWidth: el.clientWidth,
              scrollWidth: el.scrollWidth,
            })),
          );
          expect(tabs.length, `expected 3 HUD tabs at ${width}px`).toBe(3);
          for (const tab of tabs) {
            expect(tab.scrollWidth, `${lang} ${textScale}% with badges @ ${width}px: "${tab.text}" (${tab.cls})`).toBeLessThanOrEqual(tab.clientWidth + 1);
          }
          const docOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(docOverflow, `document horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);
        }

        // Second pass: without ready/alert badges.
        await page.evaluate(() => {
          const s = window.__drk!.state();
          window.__drk!.load({ ...s, tab: 'w', brk: 0, ops: 0, zl: 0, ord: null });
        });
        await expect(page.locator('.hud .tab .dot')).toHaveCount(0);

        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
          const tabs = await page.locator('.hud .tab:visible').evaluateAll(els =>
            els.map(el => ({
              cls: el.className,
              text: el.textContent?.trim() ?? '',
              clientWidth: el.clientWidth,
              scrollWidth: el.scrollWidth,
            })),
          );
          for (const tab of tabs) {
            expect(tab.scrollWidth, `${lang} ${textScale}% no badges @ ${width}px: "${tab.text}" (${tab.cls})`).toBeLessThanOrEqual(tab.clientWidth + 1);
          }
        }
        await expectHealthy(page);
      });
    }
  }

  test('1024x768 Research tab shows all branches side by side; only the tree itself scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openAt(page, 'space', { lang: 'pl' });
    await page.locator('.hud .tab.tabR').click();
    await expect(page.locator('.tree')).toBeVisible();

    const metrics = await page.evaluate(() => {
      const tscroll = document.querySelector<HTMLElement>('.tscroll')!;
      const headers = [...document.querySelectorAll<HTMLElement>('.tree .bh')].filter(el => el.offsetParent !== null);
      const distinctCols = new Set(headers.map(el => Math.round(el.getBoundingClientRect().x))).size;
      return {
        scrollWidth: tscroll.scrollWidth,
        clientWidth: tscroll.clientWidth,
        distinctCols,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(metrics.distinctCols).toBeGreaterThanOrEqual(8);
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    // A branch chip scrolls the tree sideways to its branch. (Whether the page is scrolled down to it is up to the player.)
    await page.locator('.brsel button').last().click();
    await expect.poll(() => page.evaluate(() => {
      const box = document.querySelector('.tscroll')!.getBoundingClientRect();
      const node = document.querySelector('.tree .ncell.focus .node')!.getBoundingClientRect();
      return node.left >= box.left && node.right <= box.right;
    })).toBe(true);
    expect(metrics.docOverflow).toBeLessThanOrEqual(1);
    await expectHealthy(page);
  });

  test('834x1194 Research tab uses 2-column Computer grid and clean single-branch tree', async ({ page }) => {
    await page.setViewportSize({ width: 834, height: 1194 });
    await openAt(page, 'research', { lang: 'pl' });
    await page.locator('.hud .tab.tabR').click();
    await expect(page.locator('.comp')).toBeVisible();

    const compMetrics = await page.evaluate(() => {
      const cells = [...document.querySelectorAll<HTMLElement>('.comp > .cell')].filter(el => el.offsetParent !== null);
      const xs = new Set(cells.map(c => Math.round(c.getBoundingClientRect().x)));
      const minWidth = Math.min(...cells.map(c => c.getBoundingClientRect().width));
      const clippedControls = [...document.querySelectorAll<HTMLElement>('.comp button')]
        .filter(b => b.offsetParent !== null && b.scrollWidth > b.clientWidth + 1)
        .map(b => `${b.textContent?.trim()} (${b.scrollWidth}>${b.clientWidth})`);
      return { count: cells.length, cols: xs.size, minWidth, clippedControls };
    });

    expect(compMetrics.count).toBeGreaterThanOrEqual(4);
    expect(compMetrics.cols).toBe(2);
    expect(compMetrics.minWidth).toBeGreaterThanOrEqual(200);
    expect(compMetrics.clippedControls).toEqual([]);

    // Narrow portrait tablet tree: branch selector visible, no horizontal scroll on .tscroll.
    await expect(page.locator('.brsel')).toBeVisible();
    const treeMetrics = await page.evaluate(() => {
      const tscroll = document.querySelector<HTMLElement>('.tscroll')!;
      return {
        scrollWidth: tscroll.scrollWidth,
        clientWidth: tscroll.clientWidth,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(treeMetrics.scrollWidth).toBeLessThanOrEqual(treeMetrics.clientWidth + 1);
    expect(treeMetrics.docOverflow).toBeLessThanOrEqual(1);
    await expectHealthy(page);
  });

  for (const vp of [{ width: 768, height: 1024 }, { width: 820, height: 1180 }]) {
    test(`${vp.width}x${vp.height} portrait tablet flows Workshop tools in 2 columns without overflow`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openAt(page, 'factory', { lang: 'pl' });
      await expect(page.locator('.workshop-tools')).toBeVisible();

      const layout = await page.evaluate(() => {
        const stack = document.querySelector<HTMLElement>('.workshop-tools > .workshop-stack')!;
        const cards = [...stack.children]
          .filter((el): el is HTMLElement => el instanceof HTMLElement && getComputedStyle(el).display !== 'none');
        const rects = cards.map(c => c.getBoundingClientRect());
        const distinctCols = new Set(rects.map(r => Math.round(r.x))).size;
        // Investments (first) and Materials side by side; the Research card between them in the DOM takes the row below.
        const materials = stack.querySelector('.materials')!.getBoundingClientRect();
        const sharedRow = Math.abs(rects[0].y - materials.y) <= 2 && Math.round(rects[0].x) !== Math.round(materials.x);
        const rprev = document.querySelector<HTMLElement>('.workshop-tools .rprev');
        const rprevFullWidth = rprev
          ? Math.abs(rprev.getBoundingClientRect().width - stack.getBoundingClientRect().width) <= 2
          : true;
        const app = document.querySelector<HTMLElement>('.app')!;
        return {
          cardCount: cards.length,
          distinctCols,
          sharedRow,
          rprevFullWidth,
          appOverflow: app.scrollWidth - app.clientWidth,
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

      expect(layout.cardCount).toBeGreaterThanOrEqual(2);
      expect(layout.distinctCols).toBe(2);
      expect(layout.sharedRow).toBe(true);
      expect(layout.rprevFullWidth).toBe(true);
      expect(layout.appOverflow).toBeLessThanOrEqual(1);
      expect(layout.docOverflow).toBeLessThanOrEqual(1);
      await expectHealthy(page);
    });
  }
});
