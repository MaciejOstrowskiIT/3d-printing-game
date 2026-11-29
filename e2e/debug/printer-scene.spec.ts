import { expect } from '@playwright/test';
import { printerSceneSave } from '../fixtures';
import { expectHealthy, test } from '../helpers';

test('shows purchased printer types and moves each working pool independently', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
  await page.evaluate(save => {
    window.__drk!.advanceBot!(0);
    window.__drk!.load(save);
  }, {
    ...printerSceneSave, auto: 0, farm: 0,
    printers: { resin: 1, industrial: 3 }, fleet: { miniature: 1 },
  });

  const room = page.locator('#roomSvg');
  const resin = room.locator('[data-printer="resin"] .hd');
  const industrial = room.locator('[data-printer="industrial"]');
  const industrialHead = industrial.first().locator('.hd');
  const cure = room.locator('[data-printer="cure"] .bl');
  const stationary = 'translate(0.0 0.0)';
  const parked = 'translate(0 0)';

  await expect(room).toBeVisible();
  await expect(room).toHaveAccessibleName('Garage · printers: 5');
  await expect(industrial).toHaveCount(2);
  await expect(room.locator('[data-printer="cure"]')).toHaveCount(1);
  await expect.poll(() => resin.getAttribute('transform')).not.toBe(stationary);
  await expect.poll(() => cure.getAttribute('opacity')).not.toBe('1');
  await expect(industrialHead).toHaveAttribute('transform', stationary);

  expect(await page.evaluate(() => window.__drk!.act('fleet:gardenStatue:1'))).toBe(true);
  await expect.poll(() => industrialHead.getAttribute('transform')).not.toBe(stationary);

  await room.evaluate(svg => (svg as SVGSVGElement).style.transform = 'translateX(-200vw)');
  await expect.poll(async () => {
    const before = await resin.getAttribute('transform');
    await page.waitForTimeout(130);
    const during = await resin.getAttribute('transform');
    await page.waitForTimeout(170);
    return before === during && during === await resin.getAttribute('transform');
  }).toBe(true);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Reduce motion' }).check();
  await expect(resin).toHaveAttribute('transform', parked);
  await expect(industrialHead).toHaveAttribute('transform', parked);
  await expect(cure).toHaveAttribute('opacity', '1');
  await expectHealthy(page);
});
