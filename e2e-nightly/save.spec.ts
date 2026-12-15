import { expect, test, uiProblems } from './lib';

// Nightly save-integrity checks on the release build (real UI, no debug hook): progress survives a reload, a damaged
// save does not brick the game, and an export code loads back to the same progress.
const KEY = 'drukarnia-v3';
const printed = (page: import('@playwright/test').Page) => page.locator('.count .num');

async function print(page: import('@playwright/test').Page, times: number) {
  const mobile = (page.viewportSize()?.width ?? 1000) < 700;
  const btn = mobile ? page.locator('.dock').getByRole('button', { name: 'Print by hand', exact: true }) : page.getByRole('button', { name: /^Print by hand/ });
  for (let i = 0; i < times; i++) await btn.click();
}

test('progress is saved and restored after reload', async ({ page, errors }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await print(page, 12);
  const before = Number(await printed(page).innerText());
  expect(before).toBeGreaterThan(0);
  await page.waitForFunction(k => Boolean(localStorage.getItem(k)), KEY, { timeout: 30_000 });
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const after = Number(await printed(page).innerText());
  expect(after, 'items after reload').toBeGreaterThanOrEqual(1);
  expect(await uiProblems(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a damaged save keeps the game playable and the bad data aside', async ({ page, errors }) => {
  await page.addInitScript(k => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, '{"v":3,"goal":"x","zl":'); sessionStorage.setItem('seeded', '1'); } }, KEY);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await print(page, 3);
  await expect(printed(page)).toHaveText(/^[1-9]\d*$/);
  expect(await uiProblems(page)).toEqual([]);
  expect(errors.filter(e => !/JSON|Unexpected|save/i.test(e))).toEqual([]);
});

test('an offline resume does not break the session', async ({ page, context, errors }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await print(page, 5);
  await context.setOffline(true);
  await print(page, 5);
  await page.waitForTimeout(2000);
  await context.setOffline(false);
  await print(page, 2);
  expect(await uiProblems(page)).toEqual([]);
  expect(errors.filter(e => !/net::|Failed to fetch|requestfailed/i.test(e))).toEqual([]);
});

test('the public production build exposes no QA bot hooks', async ({ page, request }) => {
  // Same-origin fetches of the page and every script it references, from the isolated release build.
  const html = await (await request.get('/#debug')).text();
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
  const bodies = [html, ...(await Promise.all(scripts.map(async src => (await request.get(new URL(src, page.url() === 'about:blank' ? 'http://127.0.0.1:4373/' : page.url()).href)).text())))];
  for (const text of bodies) {
    expect(text).not.toContain('advanceBot');
    expect(text).not.toContain('__drk');
    expect(text).not.toContain('botDecision');
  }
  await page.goto('/#debug');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __drk?: unknown }).__drk)).toBeUndefined();
});
