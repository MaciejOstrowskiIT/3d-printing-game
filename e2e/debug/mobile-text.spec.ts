import { expect, type Locator } from '@playwright/test';
import { createState } from '../../src/core/state';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

const languages = [
  {
    locale: 'en-US', scanner: '3D scanner', unlock: 'Unlock', matter: 'Matter',
    cap15k: '15.00K', fullMem: 'Memory full — add memory',
    lower: 'Filament price went down 3% last time.', higher: 'Filament price went up 3% last time.',
  },
  {
    locale: 'pl-PL', scanner: 'Skaner 3D', unlock: 'Odblokuj', matter: 'Materia',
    cap15k: '15,00\u00a0tys.', fullMem: 'Pamięć pełna — dodaj pamięć',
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

    test('keeps the full compute capacity and rate readable on phones at 360–393 px and supported text scales', async ({ page, isMobile }) => {
      test.skip(!isMobile, 'phone viewport only');
      await page.goto('/#debug');
      await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
      await page.evaluate(() => { window.__drk!.advanceBot!(0); });
      await loadStage(page, 'research');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));

      const card = page.locator('.comp-card');
      const line = card.locator('.comp-line');
      const capacity = line.locator('span');
      const value = line.locator('b');
      const rate = line.locator('small');
      const treeCard = page.locator('.research-tab > .card').nth(1);
      await expect(card.locator('.comp')).toHaveCount(0);

      for (const width of [360, 375, 393]) {
        await page.setViewportSize({ width, height: 667 });
        for (const scale of [100, 115, 130] as const) {
          await page.evaluate(s => { document.documentElement.dataset.textScale = String(s); }, scale);
          await expect(value).toContainText(copy.cap15k);
          await expectReadable(capacity);
          await expectReadable(value);
          await expectReadable(rate);
          const clipped = await capacity.evaluate(el => getComputedStyle(el).textOverflow === 'ellipsis');
          expect(clipped).toBe(false);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(overflow).toBeLessThanOrEqual(1);
        }
      }

      // Ticking across digit boundaries and reaching full memory must not shift the card or tree below it.
      await page.setViewportSize({ width: 375, height: 667 });
      await page.evaluate(() => { document.documentElement.dataset.textScale = '100'; });
      const base = await page.evaluate(() => window.__drk!.state());
      await page.evaluate(s => window.__drk!.load(s), { ...base, ops: 999 });
      const beforeCard = (await card.boundingBox())!;
      const beforeTreeGap = (await treeCard.boundingBox())!.y - beforeCard.y;

      for (const ops of [8996, 14999, 15000]) {
        await page.evaluate(s => window.__drk!.load(s), { ...base, ops });
        await expectReadable(capacity);
        await expectReadable(rate);
        if (ops === 15000) await expect(rate).toHaveText(copy.fullMem);
        const nowCard = (await card.boundingBox())!;
        const nowTreeGap = (await treeCard.boundingBox())!.y - nowCard.y;
        expect(Math.abs(nowCard.height - beforeCard.height)).toBeLessThanOrEqual(1);
        expect(Math.abs(nowTreeGap - beforeTreeGap)).toBeLessThanOrEqual(1);
      }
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
