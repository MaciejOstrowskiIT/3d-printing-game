import { expect, type Locator, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { expectHealthy, test } from '../helpers';

const TILES = [['Funds', 'funds'], ['In stock', 'stock'], ['Filament', 'fil']] as const;

const tile = (page: Page, label: string) => page.locator('.chips .chip.has-pop', { has: page.locator('small', { hasText: new RegExp(`^${label}$`) }) });

async function start(page: Page, save: object = workshop) {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(s => window.__drk!.load(s), JSON.stringify(save));
}

/** Scrolls until the sticky HUD reaches the top, as it does once the player scrolls the Workshop on a phone. */
async function stickHud(page: Page) {
  await page.evaluate(() => {
    const hud = document.querySelector('.hud')!;
    const app = document.querySelector<HTMLElement>('.app');
    if (app && /auto|scroll/.test(getComputedStyle(app).overflowY)) {
      app.scrollTop += hud.getBoundingClientRect().top - app.getBoundingClientRect().top;
      return;
    }
    window.scrollTo(0, hud.getBoundingClientRect().top + window.scrollY);
  });
  await expect.poll(() => page.locator('.hud').evaluate(e => Math.abs(e.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
}

/** The whole panel is on screen, above the bottom dock, and its close button can be tapped. */
async function expectFullyVisible(page: Page, panel: Locator) {
  const box = await panel.evaluate(e => {
    const r = e.getBoundingClientRect();
    const top = (s: string) => document.querySelector(s)!.getBoundingClientRect().top;
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight, dock: top('.dock') };
  });
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(box.w);
  expect(box.bottom).toBeLessThanOrEqual(Math.min(box.dock, box.h));
  await expect(panel.getByRole('button', { name: 'Close panel', exact: true })).toBeInViewport();
}

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Taps are checked on the phone');
  // iPhone SE (2nd and 3rd generation), where the bug was reported.
  test.use({ viewport: { width: 375, height: 667 } });

  test('a tap on the funds, stock and filament tiles opens the matching panel and a second tap closes it', async ({ page }) => {
    await start(page);
    await stickHud(page);
    for (const [label, id] of TILES) {
      const chip = tile(page, label);
      await chip.tap();
      const panel = page.locator('.hud-pop');
      await expect(panel).toHaveClass(new RegExp(`\\bpop-${id}\\b`));
      await expect(chip).toHaveAttribute('aria-expanded', 'true');
      await expectFullyVisible(page, panel);
      await chip.tap();
      await expect(panel).toHaveCount(0);
      await expect(chip).toHaveAttribute('aria-expanded', 'false');
    }
    await expectHealthy(page);
  });

  test('a tap outside or on the close button closes a tile panel', async ({ page }) => {
    await start(page);
    await stickHud(page);
    const panel = page.locator('.hud-pop');
    await tile(page, 'Filament').tap();
    await expect(panel).toHaveClass(/\bpop-fil\b/);
    // Outside the panel and the tiles (every main tile opens something now, and total playtime is not in the bar).
    // A point just above the panel, below the sticky bar: scrolling a page element to the middle of the screen would put it
    // under the panel when the page layout changes.
    const box = (await panel.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y - 24);
    await expect(panel).toHaveCount(0);
    // The dismissing tap must not open Sales through a model tile's background; a real control under the tap (a tile's
    // header button) still works, so close whatever it opened before the next check.
    if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    await tile(page, 'Funds').tap();
    await expect(panel).toHaveClass(/\bpop-funds\b/);
    await panel.getByRole('button', { name: 'Close panel', exact: true }).tap();
    await expect(panel).toHaveCount(0);
  });

  test('the WebKit tap sequence (a touch press, then a click reported as a mouse) opens the panel', async ({ page }) => {
    await start(page);
    // iOS Safari sends the click that follows a tap as a PointerEvent with pointerType "mouse".
    await tile(page, 'Funds').evaluate(el => {
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }));
      el.dispatchEvent(new PointerEvent('click', { pointerType: 'mouse', bubbles: true }));
    });
    await expect(page.locator('.hud-pop.pop-funds')).toBeVisible();
  });

  test('a tap on the bell opens the notifications panel and its entries work', async ({ page }) => {
    await start(page);
    // As a player does: with the HUD stuck to the top. Unscrolled, the phone panel (a fixed sheet whose height follows the
    // number of notifications) can cover the bell, which made the second tap flaky under load.
    await stickHud(page);
    const bell = page.locator('.hud-notif .chip.notif');
    const panel = page.locator('.hud-pop.pop-notif');
    await bell.tap();
    await expect(panel).toBeVisible();
    await expectFullyVisible(page, panel);
    await expect(panel.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();
    await bell.tap();
    await expect(panel).toHaveCount(0);

    // Close button and a tap outside.
    await bell.tap();
    await panel.getByRole('button', { name: 'Close panel', exact: true }).tap();
    await expect(panel).toHaveCount(0);
    await bell.tap();
    await expect(panel).toBeVisible();
    await page.locator('.count').tap();
    await expect(panel).toHaveCount(0);
    await expectHealthy(page);
  });

  test('a tap on a notification toast opens the notifications panel on screen', async ({ page }) => {
    await start(page);
    // A breakdown that happens after the save loaded is news, so it gets a toast.
    await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));
    const toast = page.locator('.note-toast', { hasText: /breakdown/i });
    await expect(toast).toBeVisible();
    await toast.tap();
    const panel = page.locator('.hud-pop.pop-notif');
    await expect(panel).toBeVisible();
    await expectFullyVisible(page, panel);
    await expect(panel.locator('.notif-list li').first()).toBeVisible();
    await panel.getByRole('button', { name: 'Clear all', exact: true }).tap();
    await expect(panel.locator('.notif-list')).toHaveCount(0);
  });
});

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Hover is checked on desktop');

  test('hover opens a tile panel, a click keeps it open, leaving closes it', async ({ page }) => {
    await start(page);
    const funds = tile(page, 'Funds');
    const panel = page.locator('.hud-pop');
    await funds.hover();
    await expect(panel).toHaveClass(/\bpop-funds\b/);
    await funds.click();
    await expect(panel).toHaveClass(/\bpop-funds\b/);
    await page.mouse.move(5, 700);
    await expect(panel).toHaveCount(0);
  });
});
