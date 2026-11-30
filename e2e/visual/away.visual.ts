import { expect } from '@playwright/test';
import { seededRng } from '../../src/core/ctx';
import { openAwaySummary } from '../fixtures';
import { test } from '../helpers';

test('away summary matches the baseline', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript({
    content: `
      Math.random = (${seededRng.toString()})(1);
      // Keep the server-based catch-up interval independent of request timing.
      performance.now = () => 0;
    `,
  });
  const dialog = await openAwaySummary(page);
  await page.evaluate(() => { window.__drk!.advanceBot!(0); });
  await page.evaluate(() => document.fonts.ready);
  await expect(dialog.locator('.modal-box')).toHaveScreenshot('away-summary.png');
});
