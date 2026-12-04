import { expect } from '@playwright/test';
import { createState } from '../../src/core/state';
import { expectHealthy, test } from '../helpers';

test('marks newly unlocked content until its view is opened', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: isMobile ? 'reduce' : 'no-preference' });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
  await page.evaluate(save => {
    const debug = window.__drk!;
    debug.advanceBot!(0);
    debug.load(save);
  }, { ...createState(), tab: 'r', goal: 5, total: 149, auto: 5, ops: 495, ach: ['first'] });

  const navigation = page.locator(isMobile ? '.dock' : '.hud-tabs');
  const role = isMobile ? 'button' : 'tab';
  const workshop = navigation.getByRole(role, { name: /^(Production|Workshop)/ });
  const research = navigation.getByRole(role, { name: /^Research/ });
  // On a phone Achievements live in the dock's Menu sheet; the Menu button carries their dot.
  const achievements = navigation.getByRole(role, { name: isMobile ? /^Menu/ : /^Achievements/ });
  const step = (seconds: number) => page.evaluate(dt => window.__drk!.step(dt), seconds);
  const dot = achievements.locator('.new-content-dot');

  await expect(dot).toHaveCount(0);
  await expect(workshop.locator('.new-content-dot')).toHaveCount(0);
  await step(1);
  await expect(workshop).toHaveAccessibleName(/new content/);
  await expect(achievements).toHaveAccessibleName(isMobile ? 'Menu (new content)' : 'Achievements (new content)');
  await expect(dot).toHaveCSS('animation-name', isMobile ? 'none' : 'dotPulse');

  await workshop.click();
  if (isMobile) await expect(page.locator('.materials .new-content-dot')).toBeVisible();
  const materialsToggle = page.locator('.materials .fold-btn[aria-expanded="false"]');
  if (await materialsToggle.count()) await materialsToggle.click();
  const material = page.getByRole('group', { name: 'PETG' });
  await material.scrollIntoViewIfNeeded();
  await expect(workshop.locator('.new-content-dot')).toHaveCount(0);
  await expect(page.locator('.materials .new-content-dot')).toHaveCount(0);

  await step(2);
  await expect(research).toHaveAccessibleName(/new content/);
  await expect(page.locator('.rprev .new-content-dot')).toBeVisible();
  await research.click();
  await expect(research).not.toHaveAccessibleName(/new content/);
  await expect(research.locator('.ready-count')).toBeVisible();

  await achievements.click();
  if (isMobile) await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Achievements \(new content\)/ }).click();
  await expect(dot).toHaveCount(0);
  await expect(page.locator('.ach-list .got').getByText('Second printer', { exact: true })).toBeVisible();
  await expectHealthy(page);
});
