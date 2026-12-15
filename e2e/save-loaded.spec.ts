import { expect, type Locator } from '@playwright/test';
import { exportSave } from '../src/core/save';
import { createState } from '../src/core/state';
import { MIN_TAP, expectHealthy, test } from './helpers';

async function expectTapTarget(locator: Locator, label: string) {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} bounding box`).not.toBeNull();
  expect(box!.width, `${label} width >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
  expect(box!.height, `${label} height >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
}

test('loads a save file from the title screen, auto-closes the confirmation, and keeps Continue ready', async ({ page, isMobile }) => {
  const press = (control: Locator) => (isMobile ? control.tap() : control.click());

  if (isMobile) {
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
  }

  await page.goto('/');
  const openSave = page.getByRole('button', { name: 'Save & load', exact: true });
  await expect(openSave).toBeVisible();
  await expectHealthy(page);

  await press(openSave);
  const saveDialog = page.getByRole('dialog', { name: 'Save & load' });
  await expect(saveDialog).toBeVisible();
  await saveDialog.locator('.modal-box').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => undefined));

  await expectTapTarget(saveDialog.locator('.file-btn'), 'From file button');
  const loadButton = saveDialog.getByRole('button', { name: 'Load', exact: true });
  await expectTapTarget(loadButton, 'Load button');

  const code = exportSave({ ...createState(), goal: 2, total: 120, fil: 1800, zl: 50 });
  await saveDialog.getByLabel('From file').setInputFiles({
    name: 'drukarnia-backup.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(code, 'utf8'),
  });
  await expect(saveDialog.getByRole('textbox', { name: 'Import save' })).toHaveValue(code);

  await press(loadButton);

  const compareDialog = page.getByRole('dialog', { name: 'Compare saves' });
  await expect(compareDialog).toBeVisible();
  await press(compareDialog.getByRole('button', { name: 'Use imported save', exact: true }));

  await expect(saveDialog).toBeHidden();
  await expect(compareDialog).toBeHidden();

  const notice = page.getByRole('dialog', { name: 'Save loaded' });
  await expect(notice).toBeVisible();
  await notice.locator('.modal-box').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => undefined));
  await expect(notice.getByRole('status')).toHaveText('Save loaded. Click Continue to play.');
  await expect(notice.locator('.save-loaded-bar')).toBeVisible();

  await expectTapTarget(notice.getByRole('button', { name: 'Close', exact: true }), 'Confirmation Close × button');
  await expectTapTarget(notice.getByRole('button', { name: 'OK', exact: true }), 'Confirmation OK button');
  expect(await notice.locator('.modal-box').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  // Move the desktop pointer clear of the modal box so hover does not pause the 5 s countdown.
  if (!isMobile) {
    await page.mouse.move(4, 4);
  }

  // Still on the title screen while the confirmation drains, then disappears on its own after 5 s.
  const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(page.locator('.title-screen')).toBeVisible();
  await expect(notice).toBeHidden({ timeout: 8000 });

  await expect(page.locator('.title-screen')).toBeVisible();
  await expectTapTarget(continueButton, 'Title Continue button');
  await expect(continueButton).toBeFocused();
  await expectHealthy(page);

  await press(continueButton);
  await expect(page.locator('.title-screen')).toBeHidden();
  await expect(page.locator('.count .num')).toHaveText('120');
  await expectHealthy(page);
});
