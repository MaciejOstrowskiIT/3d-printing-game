import { expect, type Page } from '@playwright/test';
import { MATERIALS } from '../../src/content/materials';
import { TREE } from '../../src/content/tree';
import { createState } from '../../src/core/state';
import { loadStage } from '../fixtures';
import { expectHealthy, openNotifications, test } from '../helpers';

// Layout jumps found by the nightly bot (#575, #607): the same states, one by one.

async function open(page: Page) {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk?.advanceBot));
  await page.evaluate(() => { window.__drk!.advanceBot!(0); }); // stop the real-time loop
  await page.evaluate(() => document.fonts.ready);
}
const patch = (page: Page, over: Record<string, unknown>) =>
  page.evaluate(x => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), ...x })); }, over);
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test('unlocking a second material does not move the purchase buttons', async ({ page }) => {
  await open(page);
  const save = { ...createState(), goal: 2, total: 20, zl: 500, fil: 1000, manualWork: 1 };
  await page.evaluate(s => window.__drk!.load(JSON.stringify(s)), save);
  const card = page.locator('.materials');
  await expect(card).toBeVisible();
  const offset = () => card.evaluate(e => Math.round(e.querySelector('.buy')!.getBoundingClientRect().top - e.getBoundingClientRect().top));
  const before = await offset();
  await patch(page, { total: Math.max(...MATERIALS.map(m => m.unlockAt)) });
  await expect(card.locator('.auto-mat')).toBeVisible();
  expect(Math.abs(await offset() - before)).toBeLessThanOrEqual(1);
});

test('in space the Research card does not move the drone and factory buttons', async ({ page }) => {
  await open(page);
  await loadStage(page, 'space');
  const belt = page.locator('.space-belt');
  const research = page.locator('.rprev');
  await expect(research).toBeVisible();
  const offset = () => belt.evaluate(e => Math.round(e.getBoundingClientRect().top - e.parentElement!.getBoundingClientRect().top));
  expect(await offset()).toBe(0);
  // Everything researched and no points to spend: the card is gone.
  await patch(page, { done: TREE.map(n => n.id), proc: 10, mem: 10, rep: 18 });
  await expect(research).toHaveCount(0);
  expect(await offset()).toBe(0);
});

for (const locale of ['pl-PL', 'en-US']) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the Compute chip and the HUD keep their size while the counter changes', async ({ page }) => {
      await open(page);
      await loadStage(page, 'research');
      const sizes = new Set<string>();
      for (const ops of [0, 38, 999, 1788, 9_999, 14_990]) {
        await patch(page, { ops });
        const chip = await box(page, '.compute-chip'), hud = await box(page, '.hud');
        sizes.add(`${chip.width} ${chip.height} ${hud.height}`);
      }
      expect([...sizes]).toHaveLength(1);
      await expectHealthy(page);
    });
  });
}

test('unlocking materials does not move the Research card', async ({ page }) => {
  await open(page);
  await loadStage(page, 'garage');
  await patch(page, { goal: 8, total: 1400 });
  const research = page.locator('.workshop-tools .rprev');
  await expect(research).toBeVisible();
  const offset = () => research.evaluate(e => Math.round(e.getBoundingClientRect().top - e.closest('.workshop-tools')!.getBoundingClientRect().top));
  const before = await offset();
  const rows = await page.locator('[data-material]').count();
  await patch(page, { total: 2000 });
  await expect(page.locator('[data-material]')).toHaveCount(rows + 2);
  expect(await offset()).toBe(before);
});

// With farms the main tile has a longer label ("main · remaining printers and farms"): it wrapped to a third line.
for (const farm of [0, 5]) for (const lang of ['pl', 'en']) for (const textScale of [100, 115, 130]) {
  test(`changing the main model does not resize the production line (${farm} farms, ${lang}, ${textScale}% text)`, async ({ page }) => {
    await page.addInitScript(prefs => localStorage.setItem('drukarnia-pref', JSON.stringify(prefs)), { lang, mute: true, textScale });
    await open(page);
    // Three designs: on a phone the third one shares its row only with the short "New design" tile.
    await loadStage(page, 'garage');
    await patch(page, { goal: 8, total: 6000, zl: 1e6, auto: 14, farm });
    await page.evaluate(() => { for (const id of ['keychain', 'bust']) window.__drk!.act(`stl:${id}`); });
    await expect(page.locator('.mtile .stepper')).toHaveCount(2);
    // Each tile, not the whole card: one row grew by as much as another shrank.
    const heights = new Set<string>();
    for (const mdl of ['fig', 'keychain', 'bust']) {
      await page.evaluate(mdl => { window.__drk!.act(`mdl:${mdl}`); }, mdl);
      await expect.poll(() => page.evaluate(() => window.__drk!.state().mdl)).toBe(mdl);
      await expect(page.locator('.mtile.main')).toHaveCount(1);
      heights.add((await page.locator('.mtile').evaluateAll(all => all.map(e => (e as HTMLElement).offsetHeight))).join());
      // The count and its label stay inside their box.
      expect(await page.locator('.mt-main').evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    }
    expect([...heights]).toHaveLength(1);
  });
}

test('a new reputation point does not move the research tree on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The Computer card folds on phones only');
  await open(page);
  await loadStage(page, 'research');
  const rep = await page.evaluate(() => window.__drk!.state().rep); // all spent, so the card starts folded
  const toggle = page.locator('.comp-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.comp-pts')).toHaveCount(0);
  const before = (await box(page, '.tree-card')).y;
  await patch(page, { rep: rep + 3 });
  await expect(page.locator('.comp-pts')).toBeVisible();
  expect((await box(page, '.tree-card')).y).toBeCloseTo(before, 0);
  await expectHealthy(page);
});

test('the Sales dialog keeps its model when the main model changes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'pl', mute: true, textScale: 130 })));
  await open(page);
  await loadStage(page, 'workshop');
  await page.locator('.workshop-sales-button, .dock [data-tut="sales"]').filter({ visible: true }).first().click();
  const title = page.locator('#sales-title');
  await expect(title).toBeVisible();
  const before = await title.textContent();
  await page.evaluate(() => { window.__drk!.act('mdl:fig'); });
  await expect.poll(() => page.evaluate(() => window.__drk!.state().mdl)).toBe('fig');
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await title.textContent()).toBe(before);
  // offsetWidth: the opening animation scales the dialog.
  expect(await page.locator('.workshop-sales .x').evaluate(e => (e as HTMLElement).offsetWidth)).toBeGreaterThanOrEqual(44);
});

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Side column and two-column Workshop');
  test.use({ viewport: { width: 1280, height: 800 } });

  test('HUD tiles keep their place while their values change length', async ({ page }) => {
    await open(page);
    await loadStage(page, 'space');
    const places = new Set<number>();
    for (const [inv, mat] of [[318, 39.9e6], [184_080, 1.05e6], [12_345_678, 915_390]]) {
      await patch(page, { inv, mat });
      const value = page.locator('.space-stock-chip > b');
      expect(await value.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      places.add((await box(page, '.compute-chip')).x);
    }
    expect([...places]).toHaveLength(1);
  });

  test('unlocking orders does not move the production line', async ({ page }) => {
    await open(page);
    await page.evaluate(s => window.__drk!.load(JSON.stringify(s)), { ...createState(), goal: 2, total: 60, zl: 500, fil: 1000, manualWork: 1 });
    await expect(page.locator('.workshop-board')).toBeVisible();
    const before = await box(page, '.workshop-board');
    await patch(page, { goal: 3, auto: 1 });
    await expect(page.locator('.orders-card')).toBeVisible();
    expect((await box(page, '.workshop-board')).y).toBeCloseTo(before.y, 0);
  });

  test('a long model name does not resize the Print button', async ({ page }) => {
    await open(page);
    await loadStage(page, 'workshop');
    const heights = new Set<number>();
    for (const mdl of ['fig', 'dragon']) {
      await patch(page, { mdl });
      heights.add((await box(page, '.side > .pbtn')).height);
    }
    expect([...heights]).toHaveLength(1);
  });

  for (const textScale of [100, 130]) {
    test(`a longer print rate does not move the Print button at ${textScale}% text`, async ({ page }) => {
      await page.addInitScript(textScale => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'pl', mute: true, textScale })), textScale);
      await open(page);
      await loadStage(page, 'workshop');
      const tops = new Set<number>();
      for (const auto of [40, 4000, 90_000]) {
        await patch(page, { auto, fleet: {}, printers: {} });
        tops.add((await box(page, '.side > .pbtn')).y);
        const rate = page.locator('.station-rate strong');
        expect(await rate.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      }
      expect([...tops]).toHaveLength(1);
    });
  }

  test('a growing sold count does not move the Sales dialog controls at 130% text', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'pl', mute: true, textScale: 130 })));
    await open(page);
    await loadStage(page, 'workshop'); // the main model has a long name: Przegubowy smok
    const heights = new Set<number>();
    for (const sold of [980, 9_999, 14_170, 999_990]) {
      await patch(page, { sold });
      await page.locator('.mtile.main .mt-head').click(); // loading a save closes the dialog
      const header = page.locator('.workshop-sales .ch');
      await expect(header).toBeVisible();
      heights.add(await header.evaluate(e => (e as HTMLElement).offsetHeight));
    }
    expect([...heights]).toHaveLength(1);
  });

  test('a design bought while the stock panel is open does not move its button', async ({ page }) => {
    await open(page);
    await loadStage(page, 'garage');
    await page.locator('[data-pop="stock"]').click();
    const button = page.locator('.pop-stock .pop-go');
    await expect(button).toBeVisible();
    await page.locator('.pop-stock').evaluate(e => Promise.all(e.getAnimations({ subtree: true }).map(a => a.finished))); // opening
    const before = (await button.boundingBox())!.y;
    const count = await page.locator('.pop-stock .pop-list li').count();
    await page.evaluate(() => {
      const s = window.__drk!.state();
      window.__drk!.load(JSON.stringify({ ...s, mdls: [...new Set([...s.mdls, 'keychain', 'bust'])] }));
    });
    await expect.poll(() => page.evaluate(() => window.__drk!.state().mdls.length)).toBeGreaterThan(count);
    await expect(button).toBeVisible();
    expect((await button.boundingBox())!.y).toBeCloseTo(before, 0);
  });

  test('Settings and Statistics stay in place when the goal card grows', async ({ page }) => {
    await open(page);
    await loadStage(page, 'workshop');
    const tops = new Set<number>();
    for (const goal of [8, 10, 13, 14]) {
      await patch(page, { goal });
      tops.add(Math.round((await box(page, '.side > .settings button')).y));
    }
    expect([...tops]).toHaveLength(1);
  });

  test('the alert badge of a collapsible card stays inside its header', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', mute: true, workshopAccordion: true })));
    await open(page);
    await loadStage(page, 'workshop');
    await patch(page, { fil: 0, zl: 0 });
    const dot = page.locator('.fold-head > .dot').first();
    await expect(dot).toBeVisible();
    const [d, h] = [(await dot.boundingBox())!, (await dot.locator('..').boundingBox())!];
    expect(d.x).toBeGreaterThanOrEqual(h.x);
    expect(d.x + d.width).toBeLessThanOrEqual(h.x + h.width);
    expect(d.y).toBeGreaterThanOrEqual(h.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});

test('a market effect that starts while the notification panel is open does not push the list down', async ({ page }) => {
  await open(page);
  await loadStage(page, 'workshop');
  const effect = (id: string) => ({ id, t: 60 });
  await patch(page, { mfx: [effect('shortage')] });
  await openNotifications(page);
  const panel = page.locator('.hud-pop.pop-notif'), chips = panel.locator('.mfx');
  await expect(chips).toBeVisible();
  await panel.evaluate(el => Promise.all(el.getAnimations().map(x => x.finished)).then(() => undefined)); // opening
  const top = async () => (await box(page, '.notif-head:not(.notif-now-head)')).y;
  const before = await top();
  // Enough chips for a second row at every width.
  await patch(page, { mfx: ['shortage', 'influencer', 'expo', 'giftGuide'].map(effect) });
  await expect(chips.locator('.mchip:not(.cal)')).toHaveCount(4);
  await page.waitForTimeout(150);
  expect(Math.abs(await top() - before)).toBeLessThanOrEqual(1);
  await expect(panel.locator('.notif-show-new')).toBeVisible();
  // The New button shows all of them.
  await panel.locator('.notif-show-new').click();
  await expect(panel.locator('.notif-show-new')).toHaveCount(0);
  const inside = () => chips.evaluate(el => el.getBoundingClientRect().bottom <= el.parentElement!.getBoundingClientRect().bottom + 1);
  await expect.poll(inside).toBe(true);
  await expectHealthy(page);
});

for (const textScale of [100, 115, 130]) test(`buying a printer does not change the height of the production line header (${textScale}% text)`, async ({ page }) => {
  await page.addInitScript(prefs => localStorage.setItem('drukarnia-pref', JSON.stringify(prefs)), { lang: 'pl', mute: true, textScale });
  await open(page);
  await loadStage(page, 'garage');
  await patch(page, { goal: 8, total: 6000, zl: 1e6, auto: 31 });
  await page.evaluate(() => { window.__drk!.act('stl:keychain'); });
  const label = page.locator('.card.line > .ch > span');
  const heights = new Set<number>();
  // "31 dodatkowych drukarek" is wider than "32 dodatkowe drukarki".
  for (const auto of [5, 31, 32, 131, 1132]) {
    await patch(page, { auto });
    await expect(label).toHaveText(/dodatkow/);
    await expect.poll(async () => (await label.innerText()).replace(/\D/g, '')).toBe(String(auto));
    heights.add(Math.round((await box(page, '.card.line > .ch')).height));
  }
  expect([...heights]).toHaveLength(1);
});
