import { expect, type Locator } from '@playwright/test';
import { createState } from '../../src/core/state';
import { test } from '../helpers';

test.use({ locale: 'pl-PL' });

async function openMaterials(panel: Locator) {
  const toggle = panel.locator('.fold-btn[aria-expanded="false"]');
  if (await toggle.count()) await toggle.click();
}

test('buys a material from its row and keeps it in reserve until selected', async ({ page }) => {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(save => window.__drk!.load(save), { ...createState(), goal: 1, total: 150, zl: 1000 });

  const panel = page.locator('section.materials');
  await openMaterials(panel);
  const petg = panel.getByRole('group', { name: 'PETG', exact: true });
  await expect(panel.getByText(/\/kg · Popyt na bieżący model \+48%/)).toBeVisible();
  await expect(panel.getByText(/Trwałość|w zapasie/)).toHaveCount(0);
  await petg.getByRole('button', { name: /^Kup 1 kg/ }).click();
  expect(await page.evaluate(() => {
    const state = window.__drk!.state();
    return { active: state.materialId, reserve: state.materialStock.petg };
  })).toEqual({ active: 'pla', reserve: 1000 });
  await petg.getByRole('button', { name: 'Użyj', exact: true }).click();
  await expect(petg.getByRole('button', { name: 'W druku', exact: true })).toBeDisabled();
});

test('offers bulk packs on touch and supports Ctrl-click and Shift-click on desktop', async ({ page, isMobile }) => {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(save => window.__drk!.load(save), { ...createState(), goal: 2, total: 150, zl: 50_000 });

  const panel = page.locator('section.materials');
  await openMaterials(panel);
  const petg = panel.getByRole('group', { name: 'PETG', exact: true });
  const reserve = () => page.evaluate(() => window.__drk!.state().materialStock.petg);
  // The modifier-key hint is for pointers with a keyboard; touch (the mobile project) hides it and offers the 10/100 kg buttons.
  if (isMobile) await expect(panel.getByText(/Ctrl.*10 kg.*Shift.*100 kg/)).toBeHidden();
  else await expect(panel.getByText(/Ctrl.*10 kg.*Shift.*100 kg/)).toBeVisible();
  await expect(page.locator('.workshop-production').getByRole('button', { name: /^Kup \d+ kg/ })).toHaveCount(0);

  for (const kg of [10, 100]) {
    const buy = petg.getByRole('button', { name: new RegExp(`^Kup ${kg} kg`) });
    if (isMobile) await buy.tap();
    else await buy.click();
  }
  expect(await reserve()).toBe(110_000);

  if (!isMobile) {
    const buy = petg.getByRole('button', { name: /^Kup 1 kg/ });
    await buy.click({ modifiers: ['Control'] });
    expect(await reserve()).toBe(120_000);
    await buy.click({ modifiers: ['Shift'] });
    expect(await reserve()).toBe(220_000);
  }
});

test('keeps Buy and Use the same size with a visible outline in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  // The disabled Buy button includes a second line with the missing amount.
  await page.evaluate(save => window.__drk!.load(save), { ...createState(), goal: 1, total: 150 });

  const panel = page.locator('section.materials');
  await openMaterials(panel);
  const petg = panel.getByRole('group', { name: 'PETG', exact: true });
  const buy = petg.getByRole('button', { name: /^Kup 1 kg/ });
  const use = petg.getByRole('button', { name: 'Użyj', exact: true });
  await expect(buy).toBeDisabled();
  await expect(use).toBeEnabled();
  const size = (element: Element) => ({ width: element.clientWidth, height: element.clientHeight });
  expect(await use.evaluate(size)).toEqual(await buy.evaluate(size));
  const outline = await use.evaluate(element => getComputedStyle(element).borderTopColor);
  const cardBorder = await panel.evaluate(element => getComputedStyle(element).borderTopColor);
  expect(outline).not.toBe(cardBorder);
});

test('switches filament by selecting a row in the HUD', async ({ page, isMobile }) => {
  await page.goto('/#debug');
  await page.waitForFunction(() => Boolean(window.__drk));
  await page.evaluate(save => window.__drk!.load(save), {
    ...createState(), goal: 1, total: 150, materialStock: { petg: 2500 },
  });

  const chip = page.locator('.hud').getByRole('button', { name: /^Filament/ });
  if (isMobile) await chip.tap();
  else await chip.hover();
  const menu = page.getByRole('dialog', { name: 'Filament według rodzajów' });
  const petg = menu.getByRole('button', { name: /^PETG/ });
  const pla = menu.getByRole('button', { name: /^PLA/ });
  await expect(pla).toHaveAttribute('aria-pressed', 'true');
  if (isMobile) await petg.tap();
  else await petg.click();
  await expect(petg).toHaveAttribute('aria-pressed', 'true');
  await expect(pla).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__drk!.state().materialId)).toBe('petg');
});
