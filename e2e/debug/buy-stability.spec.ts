import { expect, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';
import { expectHealthy, test } from '../helpers';

function workshopSave(overrides: Record<string, unknown> = {}) {
  return {
    ...createState(),
    total: 5e6,
    goal: 10,
    farmOn: true,
    panels: 10,
    farm: 1,
    racks: 1,
    printers: { resin: 2, industrial: 2, multicolor: 1, corexy: 1 },
    techs: ['industrial'],
    mdls: ['fig', 'miniature', 'gardenStatue', 'colorMascot', 'speedFigurine'],
    fleet: { miniature: 2, gardenStatue: 2, colorMascot: 1, speedFigurine: 1 },
    materialStock: { resin: 50000, petg: 50000, multicolorPla: 50000 },
    fil: 50000,
    brkT: 9999,
    ordT: 9999,
    tab: 'w',
    ...overrides,
  };
}

async function setScale(page: Page, scale: '100' | '130') {
  await page.evaluate(s => {
    if (s === '100') delete document.documentElement.dataset.textScale;
    else document.documentElement.dataset.textScale = s;
  }, scale);
  await page.evaluate(() => document.fonts.ready);
}

interface ButtonMeasure {
  cardClass: string;
  cardHeight: number;
  width: number;
  height: number;
  ok: boolean;
}

async function measureItemBuyButtons(page: Page): Promise<ButtonMeasure[]> {
  return page.evaluate(() => {
    const out: ButtonMeasure[] = [];
    for (const btn of document.querySelectorAll<HTMLElement>('.item > .buy')) {
      const card = btn.closest<HTMLElement>('.card');
      if (!card) continue;
      const br = btn.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      if (br.width === 0 || br.height === 0) continue;
      out.push({
        cardClass: card.className,
        cardHeight: cr.height,
        width: br.width,
        height: br.height,
        ok: btn.classList.contains('ok'),
      });
    }
    return out;
  });
}

for (const locale of ['pl-PL', 'en-US'] as const) {
  test.describe(locale, () => {
    test.use({ locale });

    for (const scale of ['100', '130'] as const) {
      test(`crossing affordability keeps card height and .buy width stable (${scale}% text scale)`, async ({ page, isMobile }) => {
        await page.goto('/#debug');
        await page.waitForFunction(() => Boolean(window.__drk));
        await setScale(page, scale);

        // Workshop: unaffordable -> affordable
        await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), workshopSave({ zl: 0, auto: 2 }));
        if (isMobile) await page.locator('.dock .tab').first().click();
        await expect(page.locator('.workshop-production .item > .buy').first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);

        // Verify .buy small keeps tabular-nums
        const tabular = await page.locator('.buy small').first().evaluate(el => getComputedStyle(el).fontVariantNumeric);
        expect(tabular).toContain('tabular-nums');

        const beforeWorkshop = await measureItemBuyButtons(page);
        expect(beforeWorkshop.length).toBeGreaterThan(3);
        const beforeMaterialsHeight = await page.locator('.materials').evaluate(el => el.getBoundingClientRect().height);

        await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), workshopSave({ zl: 1e12, auto: 2 }));
        await expect(page.locator('.workshop-production .item > .buy.ok').first()).toBeVisible();

        const afterWorkshop = await measureItemBuyButtons(page);
        const afterMaterialsHeight = await page.locator('.materials').evaluate(el => el.getBoundingClientRect().height);

        expect(afterWorkshop.length).toBe(beforeWorkshop.length);
        for (let i = 0; i < beforeWorkshop.length; i++) {
          expect(Math.abs(afterWorkshop[i].cardHeight - beforeWorkshop[i].cardHeight), `card ${beforeWorkshop[i].cardClass} height`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(afterWorkshop[i].width - beforeWorkshop[i].width), `button #${i} in ${beforeWorkshop[i].cardClass} width`).toBeLessThanOrEqual(1);
          expect(Math.abs(afterWorkshop[i].height - beforeWorkshop[i].height), `button #${i} in ${beforeWorkshop[i].cardClass} height`).toBeLessThanOrEqual(0.5);
        }
        expect(Math.abs(afterMaterialsHeight - beforeMaterialsHeight), '.materials card height').toBeLessThanOrEqual(0.5);

        // Research (ServerRacks): unaffordable -> affordable
        await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), workshopSave({ zl: 0, tab: 'r' }));
        await expect(page.locator('.racks .item > .buy')).toBeVisible();
        const beforeResearch = await measureItemBuyButtons(page);
        expect(beforeResearch.length).toBeGreaterThan(0);

        await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), workshopSave({ zl: 1e12, tab: 'r' }));
        await expect(page.locator('.racks .item > .buy.ok')).toBeVisible();
        const afterResearch = await measureItemBuyButtons(page);

        expect(afterResearch.length).toBe(beforeResearch.length);
        for (let i = 0; i < beforeResearch.length; i++) {
          expect(Math.abs(afterResearch[i].cardHeight - beforeResearch[i].cardHeight), `research card height`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(afterResearch[i].width - beforeResearch[i].width), `research button width`).toBeLessThanOrEqual(1);
          expect(Math.abs(afterResearch[i].height - beforeResearch[i].height), `research button height`).toBeLessThanOrEqual(0.5);
        }

        await expectHealthy(page);
      });
    }

    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 1280, height: 800 },
    ]) {
      test(`PrinterTypeCard running out of feedstock causes 0 px shift below at ${viewport.width}x${viewport.height}`, async ({ page, isMobile }) => {
        test.skip(isMobile, 'desktop viewport test');
        await page.setViewportSize(viewport);
        await page.goto('/#debug');
        await page.waitForFunction(() => Boolean(window.__drk));

        // Give the industrial printer just enough PETG to run out in ~1-2 seconds of live ticks.
        await page.evaluate(save => window.__drk!.load(JSON.stringify(save)), workshopSave({
          zl: 500,
          autoMat: false,
          materialStock: { resin: 50000, petg: 150, multicolorPla: 50000 },
          auto: 1,
          farm: 0,
        }));
        await page.evaluate(() => document.fonts.ready);

        const industrialCard = page.locator('.printer-type').nth(1);
        const feedSub = industrialCard.locator('.pt-feed .it small');
        await expect(feedSub).toContainText('·');

        // Start CLS observer and snapshot vertical positions of cards below the industrial card.
        const before = await page.evaluate(() => {
          (window as unknown as { __cls: number }).__cls = 0;
          new PerformanceObserver(list => {
            for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
              if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
            }
          }).observe({ type: 'layout-shift', buffered: false });

          const cards = [...document.querySelectorAll<HTMLElement>('.workshop-layout .card')];
          const ind = document.querySelectorAll<HTMLElement>('.printer-type')[1];
          const indTop = ind.getBoundingClientRect().top;
          return {
            indHeight: ind.getBoundingClientRect().height,
            below: cards
              .filter(c => c.getBoundingClientRect().top > indTop + 1)
              .map(c => ({ title: c.querySelector('h2')?.textContent ?? c.className, top: c.getBoundingClientRect().top })),
          };
        });
        expect(before.below.length).toBeGreaterThan(0);

        // Wait for live ticks to drain PETG to 0 and switch ptFeed -> ptFeedIdle.
        await expect(feedSub).not.toContainText('·', { timeout: 10000 });

        const after = await page.evaluate(() => {
          const cards = [...document.querySelectorAll<HTMLElement>('.workshop-layout .card')];
          const ind = document.querySelectorAll<HTMLElement>('.printer-type')[1];
          const indTop = ind.getBoundingClientRect().top;
          return {
            cls: (window as unknown as { __cls: number }).__cls,
            indHeight: ind.getBoundingClientRect().height,
            below: cards
              .filter(c => c.getBoundingClientRect().top > indTop + 1)
              .map(c => ({ title: c.querySelector('h2')?.textContent ?? c.className, top: c.getBoundingClientRect().top })),
          };
        });

        expect(Math.abs(after.indHeight - before.indHeight), 'Industrial printer card height').toBeLessThanOrEqual(0.5);
        expect(after.below.length).toBe(before.below.length);
        for (let i = 0; i < before.below.length; i++) {
          expect(Math.abs(after.below[i].top - before.below[i].top), `card "${before.below[i].title}" vertical shift`).toBeLessThanOrEqual(0.5);
        }
        expect(after.cls, 'CLS during feedstock drain').toBeLessThan(0.02);
        await expectHealthy(page);
      });
    }
  });
}
