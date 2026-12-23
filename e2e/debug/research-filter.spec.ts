import { expect } from '@playwright/test';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

test.describe('research tree filters', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'research');
    await page.evaluate(() => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), tab: 'r', ops: 1e9, zl: 1e9 })); });
    await expect(page.locator('.tree')).toBeVisible();
  });

  test('opens with a research that can be bought selected, and Unlock buys it', async ({ page, isMobile }) => {
    await expect(page.locator('.tree .ncell.focus .node.ready')).toBeVisible();
    const id = (await page.locator('.tree-detail').getAttribute('data-node'))!;
    // On a phone the tree starts below the computer card; the panel comes into view with the tree.
    await page.locator('.tree .ncell.focus').scrollIntoViewIfNeeded();
    await expect(page.locator('.tree-unlock')).toBeInViewport({ ratio: 1 });
    await page.locator('.tree-unlock').click();
    await expect(page.locator(`#n-${id}.done`)).toHaveCount(1);
    expect(await page.evaluate(() => window.__drk!.state().done)).toContain(id);
    if (!isMobile) return;
    await page.locator('.tree-info-btn').click();
    await expect(page.locator('#tree-help-pop .legend')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tree-help-pop')).toHaveCount(0);
    await page.locator('.tree-filter-btn').click();
    await expect(page.locator('.tfilter .seg button[aria-pressed="true"]')).toHaveText('All');
  });

  test('Unlock and the tree stay in place whichever research is selected', async ({ page }) => {
    const places = await page.evaluate(async () => {
      const out: string[] = [];
      const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (const chip of document.querySelectorAll<HTMLButtonElement>('.brsel button')) {
        chip.click();
        await frame();
        for (const id of [...document.querySelectorAll('.tree .node')].map(n => n.id)) {
          document.getElementById(id)?.click();
          await frame();
          const b = document.querySelector('.tree-unlock')!.getBoundingClientRect();
          const d = document.querySelector('.tree-detail')!.getBoundingClientRect();
          out.push([b.x, b.y, b.width, b.height, d.height].map(Math.round).join(' '));
        }
      }
      return out;
    });
    expect(places.length).toBeGreaterThan(30);
    expect([...new Set(places)]).toHaveLength(1);
  });

  test('names stay inside their column and clear of the node below', async ({ page }) => {
    const overlaps = await page.evaluate(async () => {
      const out: string[] = [];
      for (const chip of document.querySelectorAll<HTMLButtonElement>('.brsel button')) {
        chip.click();
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const cells = [...document.querySelectorAll<HTMLElement>('.tree .ncell')].map(e => ({ t: e.textContent, r: e.getBoundingClientRect(), over: e.scrollWidth - e.clientWidth }));
        for (const [i, a] of cells.entries()) {
          if (a.over > 1) out.push(`${a.t} is wider than its column`);
          for (const b of cells.slice(i + 1)) {
            if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) out.push(`${a.t} × ${b.t}`);
          }
        }
      }
      return out;
    });
    expect(overlaps).toEqual([]);
  });

  test('All and Unlocked change the list, and the search finds a research', async ({ page, isMobile }) => {
    const shown = page.locator('.tree .ncell:not(.off) .node');
    if (isMobile) await page.locator('.tree-filter-btn').click();
    await page.locator('.tfilter .seg button', { hasText: 'All' }).click();
    const all = await page.locator('.tree .node').count();
    await page.locator('.tfilter .seg button', { hasText: 'Unlocked' }).click();
    expect(await page.locator('.tree .node.done').count()).toBeGreaterThan(0);
    await expect(page.locator('.tree .node:not(.done)')).toHaveCount(0);
    await page.locator('.tfilter .seg button', { hasText: 'All' }).click();
    const name = (await page.locator('.tree .node b').first().textContent())!;
    await page.locator('.tsearch').fill(name.slice(0, 5));
    expect(await page.locator('.tree .node').count()).toBeLessThanOrEqual(all);
    await expect(shown.first()).toBeVisible();
    await page.locator('.tsearch').fill('zzzz-no-such-thing');
    await expect(page.locator('.tree .node')).toHaveCount(0);
    await expect(page.locator('.tree-none')).toBeVisible();
  });

  test('Unlocked shows the empty state only when the displayed branches have no matches', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Tablet and desktop breakpoints in the wide shell');
    await page.setViewportSize({ width: 834, height: 1100 });
    await page.evaluate(() => {
      window.__drk!.load({ ...window.__drk!.state(), br: 1, done: ['profil'] });
    });
    await page.getByRole('button', { name: 'Unlocked', exact: true }).click();
    const node = page.locator('.tree #n-profil');
    const empty = page.locator('.tree-none');
    await expect(node).toBeVisible();
    await expect(empty).toBeHidden();

    const production = page.locator('.brsel').getByRole('button', { name: /^Production/ });
    await production.click();
    await expect(production).toHaveAttribute('aria-pressed', 'true');
    await expect(node).toBeHidden();
    await expect(empty).toHaveText('No research matches.');

    await page.setViewportSize({ width: 1280, height: 1100 });
    await expect(node).toBeVisible();
    await expect(empty).toBeHidden();
  });
});
