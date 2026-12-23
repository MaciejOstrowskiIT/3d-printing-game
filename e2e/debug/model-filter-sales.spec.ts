import { expect, type Locator, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';
import { expectHealthy, test, MIN_TAP } from '../helpers';

/** Figurine (main) and a resin miniature owned; keychain, bust and dragon visible as designs to buy. */
const SHOP = { ...createState(), goal: 5, total: 25_000, mdls: ['fig', 'miniature'], zl: 1e5, fil: 1e6 };

async function load(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(save => window.__drk!.load(save), SHOP);
  await page.evaluate(() => document.fonts.ready);
}

const press = (target: Locator, isMobile: boolean) => (isMobile ? target.tap() : target.click());

/** Sum of layout shifts since `startShifts`, input-driven ones included: opening a dialog must not move the page at all. */
async function startShifts(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __shift: number; __shiftObs: PerformanceObserver };
    w.__shift = 0;
    w.__shiftObs = new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) w.__shift += entry.value;
    });
    w.__shiftObs.observe({ type: 'layout-shift' });
  });
}
const shifts = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __shift: number; __shiftObs: PerformanceObserver };
  for (const entry of w.__shiftObs.takeRecords() as (PerformanceEntry & { value: number })[]) w.__shift += entry.value;
  w.__shiftObs.disconnect();
  return w.__shift;
});

/** Top of an element relative to the Production line card, so page scrolling does not count. */
const offsetInLine = (el: Locator) => el.evaluate(node => node.getBoundingClientRect().top - node.closest('.line')!.getBoundingClientRect().top);

test('the type filter has a fixed row and never moves the tiles', async ({ page, isMobile }) => {
  await load(page);
  const filters = page.getByRole('group', { name: 'Filter models by printer type' });
  const chip = (name: string) => filters.getByRole('button', { name: new RegExp(`^${name} \\d+$`) });
  const tiles = page.locator('.line .mtiles');
  await expect(filters.getByRole('button')).toHaveCount(3);
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'true');
  const height = (await filters.boundingBox())!.height;
  const tilesTop = await offsetInLine(tiles);

  for (const [name, count] of [['Resin', 1], ['FDM', 4], ['All', 5]] as const) {
    await press(chip(name), isMobile);
    await expect(chip(name)).toHaveAttribute('aria-pressed', 'true');
    await expect(tiles.locator('.mtile:not(.next)')).toHaveCount(count);
    expect((await filters.boundingBox())!.height).toBe(height);
    expect(await offsetInLine(tiles)).toBe(tilesTop);
  }

  // Tap targets: 44 px on a phone for the chips and the tile headers that open Sales.
  if (isMobile) {
    for (const target of [...await filters.getByRole('button').all(), ...await tiles.locator('.mt-head:enabled').all()]) {
      // Poll: the chip tapped last is still scaled to 97% by the `button:active` press effect for a moment.
      await expect.poll(async () => {
        const box = (await target.boundingBox())!;
        return Math.min(box.width, box.height);
      }, { message: await target.innerText() }).toBeGreaterThanOrEqual(MIN_TAP);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expectHealthy(page);
});

test('a model tile opens its Sales dialog without moving the page; Escape and the backdrop close it', async ({ page, isMobile }) => {
  await load(page);
  const tile = page.locator('.mt-head', { hasText: 'Tabletop miniature' });
  const sales = page.getByRole('dialog', { name: 'Sales: Tabletop miniature' });
  const line = page.locator('.line');
  await tile.scrollIntoViewIfNeeded();
  const before = (await line.boundingBox())!;

  await startShifts(page);
  await press(tile, isMobile);
  await expect(sales).toBeVisible();
  await expect(sales.getByRole('button', { name: 'Close Sales' })).toBeFocused();
  await expect(sales.getByRole('textbox', { name: 'Price each' })).toBeVisible();

  // The box fits the screen (it scrolls inside when it must) and, with reduced motion, does not animate.
  const viewport = page.viewportSize()!;
  const boxRect = (await sales.locator('.modal-box').boundingBox())!;
  expect(boxRect.y).toBeGreaterThanOrEqual(0);
  expect(boxRect.y + boxRect.height).toBeLessThanOrEqual(viewport.height + 1);
  expect(boxRect.x + boxRect.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(await sales.locator('.modal-box').evaluate(el => getComputedStyle(el).animationName)).toBe('none');

  if (isMobile) {
    const targets = sales.locator('.x, .colors .sw button, .price-side button');
    expect(await targets.count()).toBeGreaterThan(0);
    for (const target of await targets.all()) {
      const box = (await target.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(MIN_TAP);
    }
  }

  await page.keyboard.press('Escape');
  await expect(sales).toBeHidden();
  await expect(tile).toBeFocused();

  await press(tile, isMobile);
  await expect(sales).toBeVisible();
  // A click inside the box keeps it open; one on the backdrop around it closes it.
  await sales.locator('.ch h2').click();
  await expect(sales).toBeVisible();
  await sales.click({ position: { x: 2, y: 2 } });
  await expect(sales).toBeHidden();

  expect((await line.boundingBox())!).toEqual(before);
  expect(await shifts(page)).toBeLessThan(0.02);
  await expectHealthy(page);
});

test('Sales is reachable from the Workshop as soon as it unlocks', async ({ page, isMobile }) => {
  await load(page);
  const shortcut = page.locator('.workshop-production [data-tut=sales]');
  const dock = page.locator('.dock [data-tut=sales]');

  await page.evaluate(save => window.__drk!.load(save), createState());
  await expect(shortcut).toHaveCount(0);

  await page.evaluate(save => window.__drk!.load(save), { ...createState(), goal: 1, total: 10 });
  await expect(page.locator('.line')).toHaveCount(0);
  const trigger = isMobile ? dock : shortcut;
  await expect(isMobile ? shortcut : dock).toBeHidden();
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await press(trigger, isMobile);
  const sales = page.getByRole('dialog', { name: 'Sales: Figurine' });
  await expect(sales).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sales).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('the phone dock and the stock panel open Sales for the main model', async ({ page, isMobile }) => {
  await load(page);
  const sales = page.getByRole('dialog', { name: 'Sales: Figurine' });
  const close = sales.getByRole('button', { name: 'Close Sales' });

  if (isMobile) {
    const dock = page.locator('.dock [data-tut=sales]');
    expect((await dock.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TAP);
    await dock.tap();
    await expect(sales).toBeVisible();
    await close.tap();
    await expect(sales).toBeHidden();
    await expect(page.locator('.dock .tab').first()).toHaveAttribute('aria-current', 'page');
  }

  const stock = page.locator('[data-pop=stock]:visible');
  await press(stock, isMobile);
  await press(page.locator('.hud-pop.pop-stock').getByRole('button', { name: 'Go to Sales' }), isMobile);
  await expect(page.locator('.hud-pop')).toHaveCount(0);
  await expect(sales).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sales).toBeHidden();
  await expectHealthy(page);
});
