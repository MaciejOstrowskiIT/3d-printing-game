import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createState } from '../../src/core/state';

const languages = [
  {
    locale: 'en-US',
    shop: 'Shop',
    title: 'Test shop',
    play: 'Play',
    resume: 'Continue',
    settings: 'Settings',
    pass: 'Supporter Pass',
    skin: 'Copper Printer Skin',
    buy: 'Buy',
    owned: 'Owned',
    equip: 'Equip',
    close: 'Close',
    claim: 'Claim',
    repaired: 'Printers repaired.',
    cooldown: /again in \d+:\d{2}/,
    globalLimit: /next reward in \d+:\d{2}/,
  },
  {
    locale: 'pl-PL',
    shop: 'Sklep',
    title: 'Sklep testowy',
    play: 'Graj',
    resume: 'Kontynuuj',
    settings: 'Ustawienia',
    pass: 'Karnet wspierającego',
    skin: 'Miedziana skórka drukarki',
    buy: 'Kup',
    owned: 'Posiadane',
    equip: 'Załóż',
    close: 'Zamknij',
    claim: 'Odbierz',
    repaired: 'Drukarki naprawione.',
    cooldown: /znów za \d+:\d{2}/,
    globalLimit: /kolejna nagroda za \d+:\d{2}/,
  },
];

async function openMenu(page: Page) {
  await page.locator('.dock .menu-btn').click();
  const menu = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(menu).toBeVisible();
  return menu;
}

async function startWorkshop(page: Page, buttonName: string) {
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  await expect(page.getByRole('main')).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  })).toBe(0);
}

for (const copy of languages) {
  test.describe(copy.locale, () => {
    test.use({ locale: copy.locale });

    test('purchases persist and the pass grants a reward subject to both limits', async ({ page, isMobile }) => {
      // Start with a breakdown and Overtime available. Leave ads unavailable in the QA build.
      const save = { ...createState(), goal: 3, total: 100, auto: 3, brk: 0.5 };
      await page.addInitScript(state => {
        if (localStorage.getItem('drukarnia-v3') === null) {
          localStorage.setItem('drukarnia-v3', JSON.stringify(state));
        }
      }, save);
      await page.goto('/#mockshop');

      const shop = page.getByRole('dialog', { name: copy.title, exact: true });
      const pass = shop.getByRole('listitem').filter({ hasText: copy.pass });
      const skin = shop.getByRole('listitem').filter({ hasText: copy.skin });
      const ownedPass = pass.getByRole('button', { name: copy.owned, exact: true });
      const equipSkin = skin.getByRole('button', { name: copy.equip, exact: true });

      await page.getByRole('button', { name: copy.shop, exact: true }).click();
      await pass.getByRole('button', { name: copy.buy, exact: true }).click();
      await expect(ownedPass).toBeDisabled();
      await skin.getByRole('button', { name: copy.buy, exact: true }).click();
      await expect(equipSkin).toBeEnabled();

      await page.reload();
      await startWorkshop(page, copy.resume);
      const entry = isMobile ? await openMenu(page) : page;
      await entry.getByRole('button', { name: copy.shop, exact: true }).click();
      await expect(ownedPass).toBeDisabled();
      await expect(equipSkin).toBeEnabled();
      await shop.getByRole('button', { name: copy.close, exact: true }).click();
      await expect(shop).toBeHidden();

      const repair = page.locator('[data-ad="repair"]');
      const overtime = page.locator('[data-ad="boost"]');
      const repairClaim = repair.getByRole('button', { name: copy.claim, exact: true });
      const overtimeClaim = overtime.getByRole('button', { name: copy.claim, exact: true });
      await expect(repairClaim).toBeEnabled();
      await expect(overtimeClaim).toBeEnabled();
      await repairClaim.click();
      // Not exact: the log can join it with a message that arrives at the same moment.
      await expect(page.getByText(copy.repaired).filter({ visible: true })).not.toHaveCount(0);
      await expect(repair).toContainText(copy.cooldown);
      await expect(repairClaim).toBeDisabled();
      await expect(overtime).toContainText(copy.globalLimit);
      await expect(overtimeClaim).toBeDisabled();
    });

    test('the shop has no entry on the title screen or in workshop navigation without the flag', async ({ page, isMobile }) => {
      await page.goto('/');
      const entry = page.getByRole('button', { name: copy.shop, exact: true, includeHidden: true });
      const expectNoShop = async () => {
        await expect(entry).toHaveCount(0);
        await expect(page.locator('.shop-open')).toHaveCount(0);
      };

      await expect(page.getByRole('button', { name: copy.play, exact: true })).toBeVisible();
      await expectNoShop();
      await startWorkshop(page, copy.play);
      await expectNoShop();

      const navigation = isMobile ? await openMenu(page) : page;
      if (isMobile) await expectNoShop();
      await navigation.getByRole('button', { name: copy.settings, exact: true }).click();
      await expect(page.getByRole('dialog', { name: copy.settings, exact: true })).toBeVisible();
      await expectNoShop();
    });

    test('the open dialog passes axe and fits a 360 px phone viewport', async ({ page, isMobile }) => {
      if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/#mockshop');
      await startWorkshop(page, copy.play);
      if (isMobile) await expectNoHorizontalOverflow(page);
      const navigation = isMobile ? await openMenu(page) : page;
      await navigation.getByRole('button', { name: copy.shop, exact: true }).click();
      await expect(page.getByRole('dialog', { name: copy.title, exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const { violations } = await new AxeBuilder({ page }).include('dialog.shop-dialog').analyze();
      expect.soft(violations).toEqual([]);
      if (isMobile) await expectNoHorizontalOverflow(page);
    });
  });
}
