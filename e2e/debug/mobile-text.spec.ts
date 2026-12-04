import { expect, type Locator } from '@playwright/test';
import { createState } from '../../src/core/state';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

const languages = [
  {
    locale: 'en-US', scanner: '3D scanner', unlock: 'Unlock', matter: 'Matter',
    lower: 'Filament price went down 3% last time.', higher: 'Filament price went up 3% last time.',
  },
  {
    locale: 'pl-PL', scanner: 'Skaner 3D', unlock: 'Odblokuj', matter: 'Materia',
    lower: 'Cena filamentu ostatnio spadła o 3%.', higher: 'Cena filamentu ostatnio wzrosła o 3%.',
  },
];

async function expectReadable(text: Locator) {
  await expect(text).toBeVisible();
  const overflow = await text.evaluate(el => ({
    width: el.scrollWidth - el.clientWidth,
    height: el.scrollHeight - el.clientHeight,
  }));
  expect(overflow.width).toBeLessThanOrEqual(1);
  expect(overflow.height).toBeLessThanOrEqual(1);
}

for (const copy of languages) {
  test.describe(copy.locale, () => {
    test.use({ locale: copy.locale, viewport: { width: 375, height: 667 } });
    test('fits Materials, research effects and the space HUD on a 375 px phone', async ({ page, isMobile }) => {
      test.skip(!isMobile, 'phone viewport only');
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
      await page.evaluate(() => { window.__drk!.advanceBot!(0); });
      const workshop = { ...createState(), goal: 5, total: 750, ops: 599, spoolD: -0.03 };
      const loadWorkshop = (state: typeof workshop) => page.evaluate(save => window.__drk!.load(save), state);
      await loadWorkshop(workshop);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));

      const materials = page.locator('.materials');
      const materialsToggle = materials.locator('.fold-btn[aria-expanded="false"]');
      if (await materialsToggle.count()) await materialsToggle.click();
      await expectReadable(materials.getByText(copy.lower, { exact: true }));
      const preview = page.locator('.rprev');
      const researchToggle = preview.locator('.fold-btn[aria-expanded="false"]');
      if (await researchToggle.count()) await researchToggle.click();
      const row = preview.locator('.rp-row').filter({ hasText: copy.scanner });
      await expect(row.locator('.rp-pct')).toBeVisible();
      await expectReadable(row.locator('.rp-desc'));
      const height = (await row.boundingBox())!.height;

      await loadWorkshop({ ...workshop, ops: 600, spoolD: 0.03 });
      await expectReadable(materials.getByText(copy.higher, { exact: true }));
      await expect(row.getByRole('button', { name: copy.unlock })).toBeVisible();
      await expectReadable(row.locator('.rp-desc'));
      expect((await row.boundingBox())!.height).toBe(height);

      await loadStage(page, 'space');
      await expectReadable(page.locator('.hud .chip-head').getByText(copy.matter, { exact: true }));
      const compute = page.locator('.compute-chip');
      await expectReadable(compute.locator('.chip-head small'));
      await expectReadable(compute.locator('b'));
      await loadStage(page, 'workshop');
      await expectReadable(page.locator('.orders-card:visible .special.offer .ord-short'));
      await expectReadable(page.locator('.journal-toggle span'));
    });

    test('fits the order summary in a narrow desktop column', async ({ page, isMobile }) => {
      test.skip(isMobile, 'desktop viewport only');
      await page.setViewportSize({ width: 900, height: 800 });
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
      await page.evaluate(() => { window.__drk!.advanceBot!(0); });
      await loadStage(page, 'workshop');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expectReadable(page.locator('.orders-card:visible .special.offer .ord-short'));
    });
  });
}
