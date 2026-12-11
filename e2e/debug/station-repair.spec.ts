import { expect, type Page } from '@playwright/test';
import { loadStage } from '../fixtures';
import { test } from '../helpers';

const stationRepair = (page: Page) => page.locator('.station-readout').getByRole('button', { name: 'Repair', exact: true });

async function start(page: Page) {
  await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true })));
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(() => history.replaceState(null, '', '#debug&mockads'));
  await loadStage(page, 'workshop');
  await page.evaluate(() => {
    const debug = window.__drk!;
    debug.advanceBot!(0); // Pause the live loop so only the test advances the breakdown clock.
    const state = debug.state();
    debug.load({
      ...state, brk: 0, brkT: 0.1, amOn: { ...state.amOn, kamera: false },
      ord: null, ordT: 60, dord: null, mev: null,
    });
  });
  await expect(page.locator('.station-readout')).toBeVisible();
}

async function breakPrinters(page: Page) {
  await page.evaluate(() => window.__drk!.step(0.2));
  await expect(stationRepair(page)).toBeEnabled();
}

test('repairs from the station with stable layout when the fault starts and ends', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1163, height: 728 });
  await start(page);
  await expect(stationRepair(page)).toHaveCount(0);
  const boxes = () => page.locator('.station-readout, .side .goal, .hud, .workshop-production').evaluateAll(elements =>
    elements.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }));
  const layout = await page.evaluateHandle(async () => {
    await document.fonts.ready;
    type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean };
    let cls = 0;
    const collect = (entries: PerformanceEntry[]) => {
      for (const entry of entries as Shift[]) if (!entry.hadRecentInput) cls += entry.value;
    };
    const observer = new PerformanceObserver(list => collect(list.getEntries()));
    observer.observe({ type: 'layout-shift' });
    return {
      async finish() {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        collect(observer.takeRecords());
        observer.disconnect();
        return cls;
      },
    };
  });
  const before = await boxes();

  await breakPrinters(page);
  await expect(page.locator('.hud-pop.pop-notif')).toHaveCount(0);
  await expect(stationRepair(page)).toBeInViewport();
  expect(await boxes()).toEqual(before);
  await stationRepair(page).click();
  await expect(stationRepair(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__drk!.state().brk)).toBe(0);
  expect(await boxes()).toEqual(before);
  expect(await layout.evaluate(measurement => measurement.finish())).toBeLessThan(0.02);
});

test('the breakdown toast opens the notification repair card', async ({ page, isMobile }) => {
  await start(page);
  await breakPrinters(page);
  // The toast's accessible name is its visible text (title, body and the "Repair" pill); "Go to repair" is its description.
  const toast = page.locator('.note-toast-open', { hasText: /Breakdown/i });
  if (isMobile) await toast.tap();
  else await toast.click();
  const card = page.locator('.pop-notif [data-note-destination="repair"]');
  const repair = card.getByRole('button', { name: 'Repair', exact: true });
  await expect(repair).toBeFocused();
  expect(await page.evaluate(() => window.__drk!.state().brk)).toBeGreaterThan(0);
  await expect(card.getByRole('button', { name: 'Watch an ad' })).toBeEnabled();
  await repair.click();
  await expect(stationRepair(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__drk!.state().brk)).toBe(0);
});
