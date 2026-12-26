import { expect } from '@playwright/test';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

// "Start over" turns into a longer question for 4 s. When it wrapped, the button and Save & load next to it jumped.
for (const lang of ['pl', 'en']) for (const textScale of [100, 115, 130]) {
  test(`asking before a restart does not move the Settings buttons (${lang}, ${textScale}% text)`, async ({ page }) => {
    await page.addInitScript(prefs => localStorage.setItem('drukarnia-pref', JSON.stringify(prefs)), { lang, mute: true, textScale });
    await page.goto('/#debug');
    await loadStage(page, 'garage');
    await page.locator('button:visible', { hasText: /^(Settings|Ustawienia)$/ }).first().click();
    const actions = page.locator('.settings-dialog[open] .set-actions');
    await expect(actions).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const restart = actions.locator('.set-restart');
    await restart.scrollIntoViewIfNeeded();
    // Offsets, not screen boxes: they do not depend on the scroll position or the opening animation.
    const boxes = () => actions.locator('button').evaluateAll(all => all.map(e => [(e as HTMLElement).offsetTop, (e as HTMLElement).offsetHeight, (e as HTMLElement).offsetWidth]));
    const before = await boxes();
    await restart.click();
    await expect(restart.locator('span')).toHaveText(/Sure|Na pewno/);
    expect(await boxes()).toEqual(before);
    await expect(restart.locator('span')).toHaveText(/Start over|Zacznij od nowa/, { timeout: 8000 });
    expect(await boxes()).toEqual(before);
  });
}
