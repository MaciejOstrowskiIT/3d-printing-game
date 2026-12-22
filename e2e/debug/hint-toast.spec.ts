import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { expectHealthy, test } from '../helpers';

for (const [width, height] of [[360, 640], [393, 695], [411, 768]]) {
  for (const lang of ['pl', 'en']) {
    test(`achievement toast clears first-run hints at ${width}x${height} (${lang})`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'Phone layout only');
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript(lang => {
        localStorage.setItem('drukarnia-pref', JSON.stringify({ lang, mute: true }));
      }, lang);
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk));
      await page.evaluate(() => document.fonts.ready);

      const toast = page.locator('.toasts .toast');
      const toastBoxes = () => toast.evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()));
      const seen = ['print', 'sell', 'spool', 'printer', 'research'];
      for (const scenario of ['print', 'sell', 'spool', 'printer', 'docked']) {
        const active = scenario === 'docked' ? 'printer' : scenario;
        if (scenario === 'docked') {
          // Leave no room above or below the printer target.
          await page.addStyleTag({ content: '.workshop-production { position: fixed !important; inset: 0 !important; height: 100% !important }' });
        }
        const save = {
          ...createState(),
          goal: active === 'print' ? 0 : active === 'printer' ? 2 : 1,
          total: active === 'print' ? 1 : 15,
          fil: active === 'spool' ? 100 : 1000,
          zl: 500,
          hints: { active, seen, retired: false },
        };
        await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), save);
        const card = page.locator(`.coach[data-hint="${active}"] .coach-card`);
        await expect(card).toBeVisible();
        if (scenario === 'docked') await expect(card).toHaveClass(/docked/);
        await expect(toast.first()).toBeVisible();
        const before = await toastBoxes();
        const hint = await card.boundingBox();
        const print = await page.locator('.dock .pbtn').boundingBox();
        expect(hint!.y + hint!.height).toBeLessThanOrEqual(print!.y);
        for (const box of before) {
          expect(hint!.y + hint!.height).toBeLessThanOrEqual(box.y);
          expect(box.y + box.height).toBeLessThanOrEqual(print!.y);
        }
        await card.locator('button').click();
        await expect(card).toHaveCount(0);
        expect(await toastBoxes()).toEqual(before);
      }
      await expectHealthy(page);
    });
  }
}

test('the Print hint stays still as the first achievement appears and expires', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone layout only');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(save => window.__drk!.load(save), createState());
  const card = page.locator('.coach[data-hint="print"] .coach-card');
  const toast = page.locator('.toasts .toast');
  await expect(card).toBeVisible();
  await expect(toast).toHaveCount(0);
  const before = await card.boundingBox();
  await page.evaluate(() => window.__drk!.step(6));
  await expect(toast).toBeVisible();
  expect(await card.boundingBox()).toEqual(before);
  await expect(toast).toHaveCount(0, { timeout: 8000 });
  expect(await card.boundingBox()).toEqual(before);
  await expectHealthy(page);
});
