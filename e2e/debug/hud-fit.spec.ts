import { expect } from '@playwright/test';
import { loadStage, type Stage } from '../fixtures';
import { expectHealthy, test } from '../helpers';

// #319: on narrow phones the HUD tiles cut their values ("118,36 ty…"), and the slim second row was wider than the
// screen, so Power slid out of sight. Every value and every visible label must fit, in the longer language too.

const stages: Stage[] = ['garage', 'workshop', 'factory', 'research', 'space'];

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'The narrow HUD is checked on the phone');

  for (const width of [360, 393]) for (const locale of ['pl-PL', 'en-US']) {
    test.describe(`${width} px, ${locale}`, () => {
      test.use({ viewport: { width, height: 665 }, locale });

      for (const stage of stages) {
        test(`${stage}: HUD values and labels fit`, async ({ page }) => {
          await page.goto('/#debug');
          await loadStage(page, stage);
          await expect(page.locator('.hud')).toBeVisible();
          const problems = await page.evaluate(() => {
            const out: string[] = [];
            const cut = (e: Element) => e.scrollWidth > e.clientWidth + 1;
            const more = document.querySelector('.hud .chips-more');
            if (more && cut(more)) out.push(`second row ${more.scrollWidth} > ${more.clientWidth}`);
            for (const b of document.querySelectorAll<HTMLElement>('.hud .chip b')) if (b.offsetParent && cut(b)) out.push(`value "${b.textContent}"`);
            // Labels hidden on purpose (1 px, for screen readers) do not count.
            for (const s of document.querySelectorAll<HTMLElement>('.hud .chip small')) if (s.offsetParent && s.clientWidth > 1 && cut(s)) out.push(`label "${s.textContent}"`);
            return out;
          });
          expect(problems).toEqual([]);
          await expectHealthy(page);
        });
      }
    });
  }
});
