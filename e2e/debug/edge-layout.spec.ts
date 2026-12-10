import { expect, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';
import { loadStage, printerSceneSave } from '../fixtures';
import { test } from '../helpers';

async function openGame(page: Page, width: number, height: number, uiScale = 100, textScale = 100) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ uiScale, textScale }) => {
    localStorage.setItem('drukarnia-ui-scale', String(uiScale));
    localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'pl', mute: true, textScale }));
  }, { uiScale, textScale });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
}

async function stickHud(page: Page) {
  await page.locator('.app').evaluate(app => {
    const hud = app.querySelector('.hud')!.getBoundingClientRect();
    const zoom = Number(document.documentElement.style.getPropertyValue('--ui-scale') || '1');
    app.scrollTop += Math.ceil((hud.top - app.getBoundingClientRect().top) / zoom);
  });
}

async function addTargetedNotes(page: Page) {
  await page.evaluate(() => {
    const debug = window.__drk!;
    debug.clearNotes!();
    for (const target of ['orders', 'filament', 'research'] as const) {
      debug.pushNote!({ icon: '🔔', title: 'Powiadomienie', body: `Test #482: ${target}`, target });
    }
  });
}

test('HUD badges clear their tab labels at 834px with large text', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Tablet HUD tabs use the desktop layout');
  await openGame(page, 834, 1194, 100, 130);
  await loadStage(page, 'research');
  await page.evaluate(() => {
    const debug = window.__drk!;
    const state = debug.state();
    debug.load({ ...state, tab: 'r', brk: 1, amOn: { ...state.amOn, kamera: false }, ops: 50_000, zl: 1e6 });
  });
  const tabs = page.locator('.hud .tab:has(> .dot)');
  await expect(tabs).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  const gaps = await tabs.evaluateAll(items => items.map(tab =>
    tab.querySelector('.dot')!.getBoundingClientRect().left - tab.firstElementChild!.getBoundingClientRect().right));
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(0);
});

test.describe('phone edge layouts', () => {
  test.skip(({ isMobile }) => !isMobile, 'Phone viewport checks');

  test('a landscape toast stack clears the dock and all notes reach the inbox', async ({ page }) => {
    await openGame(page, 667, 375);
    await loadStage(page, 'workshop');
    await stickHud(page);
    await addTargetedNotes(page);
    await expect(page.locator('.note-toast.has-target')).toHaveCount(3);

    await expect.poll(() => page.locator('.note-toasts').evaluate(stack => {
      const dock = document.querySelector('.dock')!;
      const dockTop = Math.min(dock.getBoundingClientRect().top, dock.querySelector('.pbtn')!.getBoundingClientRect().top);
      return stack.getBoundingClientRect().bottom - dockTop;
    })).toBeLessThanOrEqual(0);
    await expect(page.locator('.note-toast-open').first()).toBeInViewport();

    await page.locator('.hud [data-pop="notif"]').tap();
    await expect(page.locator('.notif-list li').filter({ hasText: 'Test #482:' })).toHaveCount(3);
  });

  test('the complete spool price fits at 320px with both scales raised', async ({ page }) => {
    await openGame(page, 320, 667, 120, 130);
    await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), { ...printerSceneSave, spoolG: 1000, spool: 60, spoolT: 9999 });
    const label = page.locator('.pt-feed > .buy > span').first();
    await expect(label).toHaveText(/^Kup \d+ kg · .+zł$/);
    await page.evaluate(() => document.fonts.ready);
    expect(await label.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  });

  test('the HUD sheet close button stays reachable after scrolling at 640×280', async ({ page }) => {
    await openGame(page, 640, 280, 120);
    await loadStage(page, 'workshop');
    await stickHud(page);
    await addTargetedNotes(page);
    await page.locator('.hud [data-pop="notif"]').tap();
    const sheet = page.locator('.hud-pop.pop-notif');
    const close = sheet.getByRole('button', { name: 'Zamknij okno' });
    await expect(close).toBeInViewport({ ratio: 1 });
    await sheet.locator('.notif-list li').last().scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.tap();
    await expect(sheet).toHaveCount(0);
  });

  test('the onboarding hint can be dismissed below the sticky HUD at 640×300', async ({ page }) => {
    await openGame(page, 640, 300, 120);
    await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), {
      ...createState(), goal: 1, total: 15, inv: 5, zl: 500, brkT: 9999, ordT: 9999,
      hints: { active: 'sell', seen: ['print', 'sell'], retired: false },
    });
    const hint = page.locator('.onboarding-hint');
    await expect(hint).toBeVisible();
    await stickHud(page);
    await hint.getByRole('button', { name: 'Zamknij wskazówkę' }).tap();
    await expect(hint).toHaveCount(0);
  });
});
