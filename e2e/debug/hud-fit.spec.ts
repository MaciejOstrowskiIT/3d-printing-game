import { expect, type Page } from '@playwright/test';
import { BAL } from '../../src/content/balance';
import research from '../../promo/states/research.json' with { type: 'json' };
import { loadStage, type Stage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// #319: on narrow phones the HUD tiles cut their values ("118,36 ty…"), and the slim second row was wider than the
// screen, so Power slid out of sight. Every value and every visible label must fit, in the longer language too.

const stages: Stage[] = ['garage', 'workshop', 'factory', 'research', 'space'];

async function checkHudFit(page: Page) {
  await expect(page.locator('.hud')).toBeVisible();
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const cut = (e: Element) => e.scrollWidth > e.clientWidth + 1;
    const more = document.querySelector('.hud .chips-more');
    if (more && cut(more)) out.push(`second row ${more.scrollWidth} > ${more.clientWidth}`);
    if (more) {
      const moreRect = more.getBoundingClientRect();
      for (const chip of more.querySelectorAll<HTMLElement>('.chip')) {
        if (!chip.offsetParent) continue;
        const r = chip.getBoundingClientRect();
        if (r.right > moreRect.right + 1 || r.right > innerWidth) out.push(`chip "${chip.textContent}" overflows (${r.right} > ${moreRect.right})`);
      }
    }
    for (const b of document.querySelectorAll<HTMLElement>('.hud .chip b')) if (b.offsetParent && cut(b)) out.push(`value "${b.textContent}"`);
    // Labels hidden on purpose (1 px, for screen readers) do not count.
    for (const s of document.querySelectorAll<HTMLElement>('.hud .chip small')) if (s.offsetParent && s.clientWidth > 1 && cut(s)) out.push(`label "${s.textContent}"`);
    return out;
  });
  expect(problems).toEqual([]);
  await expectHealthy(page);
}

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'The narrow HUD is checked on the phone');

  for (const width of [360, 393]) for (const locale of ['pl-PL', 'en-US']) {
    test.describe(`${width} px, ${locale}`, () => {
      test.use({ viewport: { width, height: 665 }, locale });

      for (const stage of stages) {
        test(`${stage}: HUD values and labels fit`, async ({ page }) => {
          await page.goto('/#debug');
          await loadStage(page, stage);
          await checkHudFit(page);
        });
      }

      // F-032: "729,49 tys. zł" was cut to "729,49 tys…" once funds reached the hundreds of thousands.
      for (const zl of [700_000, 999_999, 12_000_000]) {
        test(`funds ${zl} fit in the Funds tile`, async ({ page }) => {
          await page.addInitScript(lang => {
            localStorage.setItem('drukarnia-pref', JSON.stringify({ lang, mute: true }));
          }, locale.startsWith('pl') ? 'pl' : 'en');
          await page.goto('/#debug');
          await page.waitForFunction(() => Boolean(window.__drk));
          await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...research, zl }));
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await checkHudFit(page);
          const funds = page.locator('.hud .chip.big > b');
          await expect(funds).toBeVisible();
          expect(await funds.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
        });
      }

      if (width === 360) {
        test('realistic + full numbers + wide compute: second row stays in view', async ({ page }) => {
          await page.addInitScript(lang => {
            localStorage.setItem('drukarnia-pref', JSON.stringify({ lang, mute: true, notation: 'full' }));
          }, locale.startsWith('pl') ? 'pl' : 'en');
          await page.goto('/#debug');
          await page.waitForFunction(() => Boolean(window.__drk));
          await page.evaluate(s => window.__drk!.load(s), JSON.stringify({ ...research, slow: BAL.realisticSlow, rep: 100, mem: 80, ops: 40000 }));
          await checkHudFit(page);
        });
      }
    });
  }
});
