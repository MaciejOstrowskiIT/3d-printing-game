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
    const scrim = page.locator('.hud-pop-scrim');
    for (const [label, id] of TILES) {
      const chip = tile(page, label);
      await chip.tap();
      const panel = page.locator('.hud-pop');
      await expect(panel).toHaveClass(new RegExp(`\\bpop-${id}\\b`));
      await expect(chip).toHaveAttribute('aria-expanded', 'true');
      await expect(scrim).toBeVisible();
      await expectFullyVisible(page, panel);
      // The modal scrim covers the HUD bar while a sheet is open, so tapping the tile again hits the scrim and closes it.
      const cbox = (await chip.boundingBox())!;
      await page.touchscreen.tap(cbox.x + cbox.width / 2, cbox.y + cbox.height / 2);
      await expect(panel).toHaveCount(0);
      await expect(scrim).toHaveCount(0);
      await expect(chip).toHaveAttribute('aria-expanded', 'false');
    }
    await expectHealthy(page);
  });

  test('a tap on the scrim or on the close button closes a tile panel without activating anything underneath', async ({ page }) => {
    await start(page);
    await stickHud(page);
    const panel = page.locator('.hud-pop');
    const scrim = page.locator('.hud-pop-scrim');
    await tile(page, 'Filament').tap();
    await expect(panel).toHaveClass(/\bpop-fil\b/);
    await expect(scrim).toBeVisible();

    // The scrim covers the full 375×667 viewport directly under the sheet.
    const layers = await page.evaluate(() => {
      const s = document.querySelector<HTMLElement>('.hud-pop-scrim')!;
      const p = document.querySelector<HTMLElement>('.hud-pop')!;
      const sr = s.getBoundingClientRect();
      return {
        top: sr.top,
        left: sr.left,
        width: sr.width,
        height: sr.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
        scrimZ: Number(getComputedStyle(s).zIndex),
        panelZ: Number(getComputedStyle(p).zIndex),
      };
    });
    expect(layers.top).toBeLessThanOrEqual(0);
    expect(layers.left).toBeLessThanOrEqual(0);
    expect(layers.width).toBeGreaterThanOrEqual(layers.vw);
    expect(layers.height).toBeGreaterThanOrEqual(layers.vh);
    expect(layers.scrimZ).toBeLessThan(layers.panelZ);

    // Tap directly over the dock Sales button: the scrim catches the tap, closes the sheet, and Sales stays closed.
    const sales = (await page.locator('.dock [data-tut=sales]').boundingBox())!;
    const hitClass = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className ?? '', {
      x: sales.x + sales.width / 2,
      y: sales.y + sales.height / 2,
    });
    expect(hitClass).toContain('hud-pop-scrim');
    await page.touchscreen.tap(sales.x + sales.width / 2, sales.y + sales.height / 2);
    await expect(panel).toHaveCount(0);
    await expect(scrim).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // Also verify a tap above the sheet (over the workshop area) closes it without opening Sales.
    await tile(page, 'Funds').tap();
    await expect(panel).toHaveClass(/\bpop-funds\b/);
    const box = (await panel.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y - 24);
    await expect(panel).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    await tile(page, 'Funds').tap();
    await expect(panel).toHaveClass(/\bpop-funds\b/);
    await panel.getByRole('button', { name: 'Close panel', exact: true }).tap();
    await expect(panel).toHaveCount(0);
    await expect(scrim).toHaveCount(0);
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
    const scrim = page.locator('.hud-pop-scrim');
    await bell.tap();
    await expect(panel).toBeVisible();
    await expect(scrim).toBeVisible();
    await expectFullyVisible(page, panel);
    await expect(panel.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible();
    const bbox = (await bell.boundingBox())!;
    await page.touchscreen.tap(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2);
    await expect(panel).toHaveCount(0);
    await expect(scrim).toHaveCount(0);

    // Close button and a tap on the scrim outside the sheet.
    await bell.tap();
    await panel.getByRole('button', { name: 'Close panel', exact: true }).tap();
    await expect(panel).toHaveCount(0);
    await bell.tap();
    await expect(panel).toBeVisible();
    // Tap the scrim near the top of the viewport (immune to the notifications sheet growing upward as live events arrive).
    await page.touchscreen.tap(16, 16);
    await expect(panel).toHaveCount(0);
    await expect(scrim).toHaveCount(0);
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

  test('the Weekly chip sits beside the bell on row 2 without growing the stuck HUD or overflowing at 320, 375 and 390 px', async ({ page }) => {
    const sampleWeekly = [
      { id: 'wPrint', target: 500, progress: 500, reward: 5000, claimed: true },
      { id: 'wSell', target: 300, progress: 120, reward: 5000, claimed: false },
      { id: 'wOrders', target: 5, progress: 2, reward: 8000, claimed: false },
    ];
    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 667 });
      await start(page, { ...workshop, wweek: 99999, wbonus: false, wchal: [] });
      await expect(page.locator('.hud-notif .chip.weekly-chip')).toHaveCount(0);
      await stickHud(page);
      const baseHeight = await page.locator('.hud').evaluate(e => e.getBoundingClientRect().height);

      await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, wweek: 99999, wbonus: false, wchal: sampleWeekly }));
      await expect(page.locator('.hud-notif .chip.weekly-chip')).toBeVisible();
      await stickHud(page);

      const m = await page.evaluate(() => {
        const hud = document.querySelector('.hud')!.getBoundingClientRect();
        const more = document.querySelector('.hud .chips-more')!;
        const compute = document.querySelector('.hud .compute-chip')!.getBoundingClientRect();
        const weekly = document.querySelector('.hud-notif .chip.weekly-chip')!.getBoundingClientRect();
        const bell = document.querySelector('.hud-notif .chip.notif')!.getBoundingClientRect();
        return {
          hudHeight: hud.height,
          hudRight: hud.right,
          moreOverflow: more.scrollWidth > more.clientWidth + 1,
          docOverflow: document.documentElement.scrollWidth > window.innerWidth,
          compute: { top: compute.top, right: compute.right },
          weekly: { top: weekly.top, left: weekly.left, right: weekly.right },
          bell: { top: bell.top, left: bell.left, right: bell.right },
        };
      });

      expect(m.hudHeight, `stuck .hud height at ${width}px`).toBeLessThanOrEqual(baseHeight + 1);
      expect(Math.abs(m.weekly.top - m.bell.top), `weekly/bell same row at ${width}px`).toBeLessThanOrEqual(2);
      expect(Math.abs(m.compute.top - m.bell.top), `compute/bell same row at ${width}px`).toBeLessThanOrEqual(2);
      expect(m.compute.right, `compute does not overlap weekly at ${width}px`).toBeLessThanOrEqual(m.weekly.left + 1);
      expect(m.weekly.right, `weekly sits left of bell at ${width}px`).toBeLessThanOrEqual(m.bell.left + 1);
      expect(m.bell.right, `bell fits inside HUD at ${width}px`).toBeLessThanOrEqual(m.hudRight + 1);
      expect(m.moreOverflow, `row 2 chips-more does not overflow at ${width}px`).toBe(false);
      expect(m.docOverflow, `no horizontal page overflow at ${width}px`).toBe(false);
    }
    await expectHealthy(page);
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
    await expect(page.locator('.hud-pop-scrim')).toHaveCount(0);
    await funds.click();
    await expect(panel).toHaveClass(/\bpop-funds\b/);
    await expect(page.locator('.hud-pop-scrim')).toHaveCount(0);
    await page.mouse.move(5, 700);
    await expect(panel).toHaveCount(0);
  });
});
