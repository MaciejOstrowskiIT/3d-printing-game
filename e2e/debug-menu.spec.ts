import { expect } from '@playwright/test';
import { test } from './helpers';

test('the ALPHA badge opens the debug menu only with ?debug, and nothing is saved', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.alpha-badge')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ALPHA' })).toHaveCount(0);

  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'ALPHA' }).click();
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  await expect(menu).toBeVisible();

  const goal = menu.getByLabel('Goal', { exact: true });
  await goal.selectOption({ index: 6 });
  await menu.getByRole('button', { name: 'Jump to goal' }).click();
  await expect(menu.locator('.debug-stats dd').last()).toHaveText(/^#6 \/ /);
  await menu.getByRole('button', { name: '+1M zł' }).click();
  await menu.getByRole('button', { name: '+1 h' }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByRole('button', { name: 'ALPHA' })).toBeFocused();

  // The session never wrote a save: the title offers a new game, not a continue.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('staging keeps its title and badge and reloads debug edits from its own save slot', async ({ page }) => {
  // The preview server has no /staging/ folder; the real deploy puts the same files there.
  await page.route('**/staging/assets/**', route => route.continue({ url: route.request().url().replace('/staging/assets/', '/assets/') }));
  await page.goto('/staging/?debug');
  await expect(page).toHaveTitle(/^STAGING · /);
  await expect(page.locator('.staging-tag')).toHaveText('STAGING');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const badge = page.getByRole('button', { name: 'STAGING' });
  await expect(badge).toHaveCSS('pointer-events', 'auto');
  await badge.click();
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: '+1M zł' }).click();
  await expect(menu.locator('.debug-stats dd').first()).toHaveText(/^1,000,/);
  await menu.getByRole('button', { name: '+10K figurines' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await badge.click();
  await expect(menu.locator('.debug-stats dd').first()).toHaveText(/^1,000,/);
  expect(await page.evaluate(() => localStorage.getItem('drukarnia-v3'))).toBeNull();
});

test('debug menu v2 sections render, the QA overlay adds no layout shift and lets clicks through', async ({ page }) => {
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'ALPHA' }).click();
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  for (const section of ['Overview', 'State inspector', 'Events', 'Simulation', 'Unlocks', 'Quality assurance']) {
    await menu.getByRole('tab', { name: section, exact: true }).click();
    await expect(menu.getByRole('tabpanel', { name: section, exact: true })).toBeVisible();
  }
  await menu.getByRole('tab', { name: 'Overview' }).click();

  // A change from the menu lands in the debug log.
  await menu.getByRole('button', { name: '+1M zł' }).click();
  await expect(menu.locator('.debug-log-line').first()).toContainText('+1M zł');

  await menu.getByRole('tab', { name: 'Quality assurance' }).click();
  // The overlay must not move the page. Page-wide CLS over a while also counts the running game (toasts arriving,
  // the HUD counter changing width), so compare the layout frame by frame around the switch instead.
  const frame = () => page.evaluate(async () => {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const boxes = [document.documentElement, document.querySelector('.app'), ...document.querySelectorAll('.app > *, .workshop-tools')];
    return boxes.flatMap(el => {
      const r = el?.getBoundingClientRect();
      return r ? [[el!.className || el!.tagName, Math.round(r.x), Math.round(r.y), Math.round(r.width)].join(' ')] : [];
    });
  });
  const layoutBefore = await frame();
  await menu.getByLabel('Show QA overlay').check();
  expect(await frame()).toEqual(layoutBefore);
  await page.keyboard.press('Escape');
  const overlay = page.getByRole('status', { name: 'QA overlay' });
  await expect(overlay).toContainText('FPS');
  await expect(overlay).toHaveCSS('position', 'fixed');
  await expect(overlay).toHaveCSS('pointer-events', 'none');
});

test('the backtick opens the menu, search reaches actions in every tab, and nothing scrolls sideways', async ({ page }) => {
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  await page.keyboard.press('`');
  await expect(menu).toBeVisible();
  expect(await menu.locator('.modal-box').evaluate(box => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);

  // A command without arguments runs directly from another view.
  await page.keyboard.press('Control+k');
  const search = menu.getByRole('combobox', { name: 'Search commands' });
  await expect(search).toBeFocused();
  await search.fill('simulation speed');
  const selectedCommand = menu.getByRole('listbox', { name: 'Commands' }).getByRole('option', { selected: true });
  await search.press('ArrowDown');
  await expect(selectedCommand).toContainText('×5');
  await search.press('ArrowUp');
  await expect(selectedCommand).toContainText('×1');
  await search.fill('space go');
  await expect(menu.getByRole('option', { name: /Go to space.*Milestones/ })).toBeVisible();
  await search.press('Enter');
  await expect(menu.locator('.debug-log-line').first()).toContainText('unlocks.space');
  await page.keyboard.press('Control+k');
  await search.fill('space go');
  await expect(menu.getByRole('option', { name: /Already in space/ })).toHaveAttribute('aria-disabled', 'true');

  // A command with arguments opens its section and focuses the form.
  await search.fill('set money');
  await search.press('Enter');
  await expect(menu.getByRole('tab', { name: 'State inspector' })).toHaveAttribute('aria-selected', 'true');
  await expect(menu.getByLabel('Money (zł)', { exact: true })).toBeFocused();
  await menu.getByLabel('Money (zł)', { exact: true }).fill('4321.25');
  await menu.getByRole('button', { name: 'Set Money (zł)', exact: true }).click();
  await expect(menu.locator('.debug-stats dd').first()).toContainText('4,321.25');
  await expect(menu.getByRole('button', { name: '+1M zł' })).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.locator('body').press('`');
  await expect(menu).toBeVisible();
  await page.locator('body').press('`');
  await expect(menu).toBeHidden();
});

test('a deep link loads a preset, a goal and a speed when the workshop opens', async ({ page }) => {
  await page.goto('/?debug&preset=factory&goal=12&speed=0');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.goal-title').first()).toHaveText('Memory for the farm design');
  await page.keyboard.press('`');
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  await expect(menu.locator('.debug-stats dd').last()).toHaveText(/^#12 \/ /);
  await menu.getByRole('tab', { name: 'Simulation' }).click();
  await expect(menu.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'true');

  // Without ?debug the same parameters do nothing.
  await page.goto('/?preset=factory&goal=12&speed=0');
  await expect(page.getByRole('button', { name: 'ALPHA' })).toHaveCount(0);
});

test('switching debug tabs keeps the dialog and its tab bar in place', async ({ page }) => {
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  await page.keyboard.press('`');
  await expect(menu).toBeVisible();
  const tabs = menu.getByRole('tab');
  const where = async () => {
    const box = await menu.locator('.modal-box').boundingBox();
    const bar = await menu.getByRole('tablist').boundingBox();
    return [box!, bar!].map(({ x, y, width, height }) => [x, y, width, height].map(Math.round));
  };
  // Measure after the dialog's open animation, then after each tab switch.
  const settled = () => menu.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
  await settled();
  const first = await where();
  for (let i = 0; i < await tabs.count(); i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    await settled();
    expect(await where(), `after the tab "${await tabs.nth(i).innerText()}"`).toEqual(first);
  }
});

test('DevTools stays readable at the supported widths', async ({ page }) => {
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.keyboard.press('`');
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const tab of await menu.getByRole('tab').all()) {
      await tab.click();
      const panel = menu.getByRole('tabpanel');
      await expect(panel).toBeVisible();
      const overflow = await panel.evaluate(el =>
        [el, el.closest('.debug-main')!, el.closest('.debug-shell')!].map(box => box.scrollWidth - box.clientWidth));
      expect(overflow, `${width}px, ${await tab.innerText()}`).toEqual([0, 0, 0]);
    }
  }
});

test('simulation, event commands and snapshot actions share the global log', async ({ page }) => {
  await page.goto('/?debug&goal=6');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.keyboard.press('`');
  const menu = page.getByRole('dialog', { name: 'PrintEmpire DevTools' });
  await menu.getByRole('tab', { name: 'Simulation' }).click();
  await menu.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(menu.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: '1 s', exact: true }).click();

  await menu.getByRole('tab', { name: 'Events' }).click();
  await menu.getByRole('button', { name: 'Trigger market event' }).click();
  await menu.getByRole('tab', { name: 'State inspector' }).click();
  await menu.getByLabel('Snapshot name').fill('Before import');
  await menu.getByRole('button', { name: 'Save snapshot' }).click();
  await expect(menu.getByText('Before import')).toBeVisible();

  await menu.getByRole('button', { name: 'Load preset' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Load preset?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(menu.getByRole('button', { name: 'Load preset' })).toBeFocused();

  await page.keyboard.press('Control+k');
  const search = menu.getByRole('combobox', { name: 'Search commands' });
  await search.fill('clear achievements');
  await search.press('Enter');
  await expect(page.getByRole('alertdialog', { name: 'Clear all?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await expect(menu.locator('.debug-log-line')).toHaveCount(4);

  const filter = menu.getByLabel('Filter activity log');
  await filter.fill('market');
  await expect(menu.locator('.debug-log-line')).toHaveCount(1);
  await expect(menu.locator('.debug-log-line')).toContainText('events.market');
  await menu.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(menu.locator('.debug-log-line')).toHaveCount(0);
});

test('the debug badge stays on the sidebar brand card when the page scrolls', async ({ page, isMobile }) => {
  test.skip(isMobile, 'On phones the sidebar is not sticky and the badge scrolls with the header');
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const badge = page.locator('.alpha-badge.debug');
  await expect(badge).toBeVisible();
  const at = () => page.evaluate(() => {
    const b = document.querySelector('.alpha-badge.debug')!.getBoundingClientRect();
    const card = document.querySelector('.side .brand')!.getBoundingClientRect();
    return { dx: Math.round(b.x - card.x), dy: Math.round(b.y - card.y), scrollable: document.documentElement.scrollHeight > innerHeight };
  });
  const before = await at();
  await badge.click();
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.querySelector<HTMLElement>('.app')!.style.minHeight = '300vh'; scrollTo(0, 600); });
  expect((await at())).toEqual({ ...before, scrollable: true });
  await badge.click({ trial: true });
});
