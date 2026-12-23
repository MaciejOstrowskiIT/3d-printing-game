import { expect, type Page } from '@playwright/test';
import { MATERIAL } from '../../src/content/materials';
import { spoolPrice } from '../../src/core/formulas';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

/** Tops and heights of Close and the purchase buttons. */
const boxes = (page: Page) => page.locator('.hud-pop.pop-fil').evaluate(panel =>
  [panel, ...panel.querySelectorAll('.pop-x, .pop-buy .buy')].map(e => {
    const { top, height } = e.getBoundingClientRect();
    return [Math.round(top * 10) / 10, Math.round(height * 10) / 10];
  }));

for (const lang of ['en', 'pl'] as const) for (const textScale of [100, 130]) {
  test(`money for a bigger pack does not move the filament panel (${lang}, ${textScale}% text)`, async ({ page }) => {
    await page.addInitScript(prefs => localStorage.setItem('drukarnia-pref', JSON.stringify(prefs)), { lang, mute: true, textScale });
    await page.goto('/#debug');
    await loadStage(page, 'workshop');
    await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
    await page.evaluate(() => { window.__drk!.advanceBot!(0); }); // stop the real-time loop
    const setFunds = (zl: number) => page.evaluate(x => { window.__drk!.load({ ...window.__drk!.state(), zl: x }); }, zl);

    const state = await page.evaluate(() => window.__drk!.state());
    const price = spoolPrice(state, MATERIAL[state.materialId], 100_000);
    await setFunds(price - 1);
    await page.locator('[data-pop="fil"]').click();
    const packs = page.locator('.pop-fil .pop-buy .buy');
    await expect(packs).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(packs.nth(1)).toBeEnabled();
    await expect(packs.nth(2)).toBeDisabled();
    await page.locator('.hud-pop.pop-fil').evaluate(e => Promise.all(e.getAnimations().map(x => x.finished)).then(() => undefined));
    const before = await boxes(page);
    expect(before.length).toBe(5);

    await setFunds(price + 1);
    await expect(packs.nth(2)).toBeEnabled();
    await expect(packs.locator('small')).toHaveCount(0);
    expect(await boxes(page)).toEqual(before);
  });
}
