import { expect, test, type Page } from '@playwright/test';
import { createState } from '../src/core/state';

// The Pages build fetches the research tree as a file of its own (ui/components/research/tree.pages.tsx).
test.use({ serviceWorkers: 'block' });

async function openResearch(page: Page) {
  await page.addInitScript(save => {
    localStorage.setItem('drukarnia-v3', JSON.stringify(save));
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true, hints: false }));
  }, { ...createState(), goal: 8, total: 200, sold: 60, auto: 5, ops: 1000, zl: 100, manualWork: 1, done: ['profil', 'dysza', 'fw'] });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('[data-tut=research]:visible').first().click();
}

test('the tree is loaded after the start and a research can be bought', async ({ page }) => {
  await openResearch(page);
  await page.locator('.tree .ncell.focus .node.ready').scrollIntoViewIfNeeded();
  const id = (await page.locator('.tree-detail').getAttribute('data-node'))!;
  await page.locator('.tree-unlock').click();
  await expect(page.locator(`#n-${id}.done`)).toHaveCount(1);
});

test('a tree that cannot be loaded offers a reload', async ({ page }) => {
  await page.route('**/assets/tree-*.js', route => route.abort());
  await openResearch(page);
  await expect(page.locator('.tree-card').getByRole('button', { name: 'Could not load the research tree. Reload the page' })).toBeVisible();
});
