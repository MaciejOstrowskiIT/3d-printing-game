import { expect } from '@playwright/test';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

for (const viewport of [
  { width: 941, height: 1353 },
  { width: 1353, height: 941 },
]) {
  test(`report dialog wraps whole words while save dialog keeps break-all at ${viewport.width}x${viewport.height}`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'tablet viewport test');
    await page.setViewportSize(viewport);
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    await loadStage(page, 'workshop');
    await expect(page.locator('.app')).toBeVisible();

    const reportDialog = page.locator('dialog[aria-labelledby="report-title"]');
    await reportDialog.evaluate(el => (el as HTMLDialogElement).showModal());
    const reportTextarea = reportDialog.locator('textarea.report-text');
    await expect(reportTextarea).toBeVisible();

    const reportStyle = await reportTextarea.evaluate(el => {
      const cs = getComputedStyle(el);
      return { wordBreak: cs.wordBreak, overflowWrap: cs.overflowWrap };
    });
    expect(reportStyle.wordBreak).toBe('normal');
    expect(reportStyle.overflowWrap).toBe('anywhere');

    // Long unbreakable token must still wrap inside the textarea without horizontal overflow.
    await reportTextarea.fill('Word boundary test ' + 'x'.repeat(120));
    const overflow = await reportTextarea.evaluate(el => el.scrollWidth > el.clientWidth);
    expect(overflow).toBe(false);

    await reportDialog.evaluate(el => (el as HTMLDialogElement).close());

    const saveDialog = page.locator('dialog[aria-labelledby="save-title"]');
    await saveDialog.evaluate(el => (el as HTMLDialogElement).showModal());
    const saveTextarea = saveDialog.locator('#save-code');
    await expect(saveTextarea).toBeVisible();
    const saveWordBreak = await saveTextarea.evaluate(el => getComputedStyle(el).wordBreak);
    expect(saveWordBreak).toBe('break-all');
  });
}
