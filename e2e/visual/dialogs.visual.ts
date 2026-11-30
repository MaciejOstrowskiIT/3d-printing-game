import { expect, type Page } from '@playwright/test';
import { seededRng } from '../../src/core/ctx';
import { loadStage, type Stage } from '../fixtures';
import { expectHealthy, openFundsPanel, openNotifications, test } from '../helpers';

const FIXED_TIME = new Date('2026-02-03T12:00:00Z');

test.describe.configure({ mode: 'parallel' });

async function openFrozenStage(page: Page, isMobile: boolean, stage: Stage, extra?: Record<string, unknown>) {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript({ content: `Math.random = (${seededRng.toString()})(1);` });
  await page.clock.setFixedTime(FIXED_TIME);
  await page.route(url => url.searchParams.has('_clock'), route => route.fulfill({ status: 200, body: '' }));

  await page.goto('/#debug');
  await expect(page.locator('.title-screen')).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
  await page.evaluate(() => { window.__drk!.advanceBot!(0); });
  await loadStage(page, stage);
  if (extra) {
    await page.evaluate(x => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), ...x })); }, extra);
  }
  await expect(page.locator('.app')).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expectHealthy(page);
}

test('prestige / run summary matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'space');
  const card = page.locator('section.card.wide.prestige');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveScreenshot('prestige.png');
});

test('end screen matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'space', { end: true });
  const box = page.locator('.end .end-box');
  await expect(box).toBeVisible();
  await expect(box).toHaveScreenshot('end-screen.png');
});

test('settings dialog matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'workshop');
  if (isMobile) {
    await page.locator('.dock .menu-btn').click();
    await page.locator('.menu-list button').nth(2).click();
  } else {
    await page.locator('.side .settings button').first().click();
  }
  const modal = page.locator('dialog[open] .modal-box');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveScreenshot('settings.png');
});

test('menu sheet matches the baseline', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Menu sheet is mobile-only');
  await openFrozenStage(page, isMobile, 'workshop');
  await page.locator('.dock .menu-btn').click();
  await expect(page.locator('dialog.menu-sheet[open] .modal-box')).toBeVisible();
  await expect(page).toHaveScreenshot('menu-sheet.png');
});

test('notifications panel matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'factory');
  await openNotifications(page);
  await expect(page.locator('.hud-pop.pop-notif')).toHaveScreenshot('notifications.png');
});

test('HUD funds panel matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'factory');
  await openFundsPanel(page);
  await expect(page.locator('.hud-pop.pop-funds')).toHaveScreenshot('hud-funds.png');
});

test('HUD filament panel matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'factory');
  await page.locator('.chips .chip.has-pop').nth(1).click();
  const panel = page.locator('.hud-pop.pop-fil');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveScreenshot('hud-filament.png');
});

test('HUD stock panel matches the baseline', async ({ page, isMobile }) => {
  await openFrozenStage(page, isMobile, 'factory');
  await page.locator('.chips .chip.has-pop').nth(2).click();
  const panel = page.locator('.hud-pop.pop-stock');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveScreenshot('hud-stock.png');
});
