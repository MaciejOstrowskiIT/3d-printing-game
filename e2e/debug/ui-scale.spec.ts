import { expect, type Page } from '@playwright/test';
import workshop from '../../promo/states/workshop.json' with { type: 'json' };
import { loadStage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

const SCALES = [70, 100, 120] as const;

async function waitForLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test('slider updates live, persists across reloads, resets to 100%, and stays below CLS 0.02', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop interaction and reload test');
  await page.setViewportSize({ width: 1180, height: 700 });
  await page.goto('/#debug');
  await loadStage(page, 'workshop');
  await waitForLayout(page);

  const hudBefore = await page.locator('.hud').evaluate(el => el.getBoundingClientRect().height);

  await page.locator('.side .settings button', { hasText: /Settings|Ustawienia/ }).click();
  const dialog = page.locator('.settings-dialog[open]');
  await expect(dialog).toBeVisible();

  const slider = dialog.locator('.set-ui-scale input[type="range"]');
  const output = dialog.locator('.set-ui-scale output');
  const reset = dialog.locator('.set-ui-scale-reset');

  await expect(slider).toHaveValue('100');
  await expect(output).toHaveText('100%');
  await expect(reset).toBeDisabled();

  // Live preview while changing the slider to 85%.
  await slider.fill('85');
  await slider.dispatchEvent('input');
  await waitForLayout(page);

  await expect(output).toHaveText('85%');
  await expect(reset).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem('drukarnia-ui-scale'))).toBe('85');
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--ui-scale'))).toBe('0.85');

  const hudScaled = await page.locator('.hud').evaluate(el => el.getBoundingClientRect().height);
  expect(hudScaled).toBeLessThan(hudBefore * 0.92);

  // Reload and verify scale is applied before first paint with CLS < 0.02.
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__drk));
  await waitForLayout(page);

  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--ui-scale'))).toBe('0.85');
  const cls = await page.evaluate(() => {
    const entries = performance.getEntriesByType('layout-shift') as (PerformanceEntry & { value: number; hadRecentInput: boolean })[];
    return entries.filter(e => !e.hadRecentInput).reduce((sum, e) => sum + e.value, 0);
  });
  expect(cls).toBeLessThan(0.02);

  // Reset to 100% via the button in Settings.
  await loadStage(page, 'workshop');
  await page.locator('.side .settings button', { hasText: /Settings|Ustawienia/ }).click();
  await expect(dialog).toBeVisible();
  await reset.click();
  await waitForLayout(page);

  await expect(slider).toHaveValue('100');
  await expect(output).toHaveText('100%');
  await expect(reset).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('drukarnia-ui-scale'))).toBeNull();
  await expectHealthy(page);
});

for (const [label, viewport, mobile] of [
  ['desktop (1280×800)', { width: 1280, height: 800 }, false],
  ['tablet landscape (1180×700)', { width: 1180, height: 700 }, false],
  ['phone portrait (393×665)', { width: 393, height: 665 }, true],
] as const) {
  for (const scale of SCALES) {
    test(`no overflow, full-height shell, aligned popover and tree lines at ${scale}% on ${label}`, async ({ page, isMobile }) => {
      test.skip(isMobile !== mobile, mobile ? 'Phone portrait test' : 'Desktop/tablet test');
      await page.setViewportSize(viewport);
      await page.addInitScript(s => {
        localStorage.setItem('drukarnia-ui-scale', String(s));
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
      }, scale);
      await page.goto('/#debug');
      await loadStage(page, 'research');
      await waitForLayout(page);

      const m = await page.evaluate(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const app = document.querySelector('#app')!.getBoundingClientRect();
        const side = document.querySelector('.side')!.getBoundingClientRect();
        const dock = document.querySelector('.dock')?.getBoundingClientRect() ?? null;
        return {
          vw, vh,
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
          appHeight: app.height,
          sideHeight: side.height,
          dockBottom: dock?.bottom ?? null,
        };
      });

      expect(m.scrollW, 'no horizontal overflow').toBeLessThanOrEqual(m.clientW + 1);
      if (mobile) {
        expect(Math.abs(m.appHeight - m.vh), '#app fills viewport height on phone').toBeLessThanOrEqual(3);
        expect(Math.abs((m.dockBottom ?? 0) - m.vh), 'dock sits at bottom of viewport').toBeLessThanOrEqual(3);
      } else {
        expect(Math.abs(m.sideHeight - m.vh), 'sidebar fills viewport height').toBeLessThanOrEqual(3);
      }

      // Open HUD Filament popover and verify it stays inside the viewport.
      await page.locator('[data-pop="fil"]').click();
      const pop = page.locator('.hud-pop');
      await expect(pop).toBeVisible();
      await waitForLayout(page);
      const popRect = await pop.evaluate(el => el.getBoundingClientRect());
      expect(popRect.left, 'popover left inside viewport').toBeGreaterThanOrEqual(-1);
      expect(popRect.right, 'popover right inside viewport').toBeLessThanOrEqual(viewport.width + 1);
      expect(popRect.bottom, 'popover bottom inside viewport').toBeLessThanOrEqual(viewport.height + 1);
      await page.keyboard.press('Escape');

      // Check research tree SVG connector alignment.
      await page.locator(mobile ? '.dock [data-tut="research"]' : '.hud [data-tut="research"]').click();
      await expect(page.locator('.tree')).toBeVisible();
      await waitForLayout(page);
      const treeCheck = await page.evaluate(() => {
        const tree = document.querySelector('.tree')!.getBoundingClientRect();
        const svg = document.querySelector('.tree > svg')!.getBoundingClientRect();
        const paths = document.querySelectorAll('.tree > svg path').length;
        return { dw: Math.abs(tree.width - svg.width), dh: Math.abs(tree.height - svg.height), paths };
      });
      expect(treeCheck.dw, 'tree SVG width matches tree container').toBeLessThanOrEqual(4);
      expect(treeCheck.dh, 'tree SVG height matches tree container').toBeLessThanOrEqual(4);
      if (!mobile) expect(treeCheck.paths, 'desktop research tree draws connector paths').toBeGreaterThan(0);

      // Open Settings dialog and verify it fits within the viewport at this scale.
      if (mobile) {
        await page.locator('.dock .menu-btn').click();
        await page.locator('.menu-sheet button', { hasText: /Settings|Ustawienia/ }).click();
      } else {
        await page.locator('.side .settings button', { hasText: /Settings|Ustawienia/ }).click();
      }
      const modalBox = page.locator('.settings-dialog[open] .modal-box');
      await expect(modalBox).toBeVisible();
      await waitForLayout(page);
      const mb = await modalBox.evaluate(el => el.getBoundingClientRect());
      expect(mb.left, 'Settings dialog left inside viewport').toBeGreaterThanOrEqual(-1);
      expect(mb.right, 'Settings dialog right inside viewport').toBeLessThanOrEqual(viewport.width + 1);
      expect(mb.height, 'Settings dialog fits viewport height').toBeLessThanOrEqual(viewport.height + 1);
      await page.keyboard.press('Escape');

      await expectHealthy(page);
    });
  }
}

for (const scale of SCALES) {
  test(`tutorial spotlight aligns with target at ${scale}%`, async ({ page, isMobile }) => {
    await page.setViewportSize(isMobile ? { width: 393, height: 665 } : { width: 1180, height: 700 });
    await page.addInitScript(s => {
      localStorage.setItem('drukarnia-ui-scale', String(s));
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
    }, scale);
    await page.goto('/');
    await expect(page.locator('.tut-offer')).toBeVisible();
    await page.locator('.tut-offer .pbtn').click();
    await expect(page.locator('.tut-spot')).toBeVisible();
    await waitForLayout(page);

    const align = await page.evaluate(() => {
      const target = [...document.querySelectorAll<HTMLElement>('.pbtn')].find(el => el.getClientRects().length > 0)!;
      const spot = document.querySelector('.tut-spot')!.getBoundingClientRect();
      const t = target.getBoundingClientRect();
      const z = Number(document.documentElement.style.getPropertyValue('--ui-scale') || '1');
      const pad = 6 * z;
      return {
        dLeft: Math.abs((t.left - pad) - spot.left),
        dTop: Math.abs((t.top - pad) - spot.top),
        dWidth: Math.abs((t.width + pad * 2) - spot.width),
        dHeight: Math.abs((t.height + pad * 2) - spot.height),
      };
    });

    expect(align.dLeft, 'spotlight left aligns with target').toBeLessThanOrEqual(4);
    expect(align.dTop, 'spotlight top aligns with target').toBeLessThanOrEqual(4);
    expect(align.dWidth, 'spotlight width aligns with target').toBeLessThanOrEqual(4);
    expect(align.dHeight, 'spotlight height aligns with target').toBeLessThanOrEqual(4);
    await expectHealthy(page);
  });
}

for (const scale of SCALES) {
  test(`phone notification toast never overlaps HUD at ${scale}%`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phone toast positioning check');
    await page.setViewportSize({ width: 393, height: 665 });
    await page.addInitScript(s => {
      localStorage.setItem('drukarnia-ui-scale', String(s));
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true }));
    }, scale);
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    await page.evaluate(s => window.__drk!.load(s), JSON.stringify(workshop));
    await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...workshop, brk: 1, fails: workshop.fails + 1 }));

    const toast = page.locator('.note-toast', { hasText: /breakdown/i });
    await expect(toast).toBeVisible();
    await waitForLayout(page);

    const check = await page.evaluate(() => {
      const t = document.querySelector('.note-toast')!.getBoundingClientRect();
      const hud = document.querySelector('.hud')!.getBoundingClientRect();
      const overlap = Math.min(t.bottom, hud.bottom) - Math.max(t.top, hud.top);
      return { overlap, top: t.top, bottom: t.bottom, vh: window.innerHeight };
    });
    expect(check.overlap, 'toast does not overlap HUD').toBeLessThanOrEqual(0);
    expect(check.top, 'toast top inside viewport').toBeGreaterThanOrEqual(0);
    expect(check.bottom, 'toast bottom in upper half of screen').toBeLessThan(check.vh / 2);
    await expectHealthy(page);
  });
}
