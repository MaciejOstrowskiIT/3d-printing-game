import { expect, type Locator } from '@playwright/test';
import { MIN_TAP, expectHealthy, test } from './helpers';

async function expectTapTarget(locator: Locator, label: string) {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} bounding box`).not.toBeNull();
  expect(box!.width, `${label} width >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
  expect(box!.height, `${label} height >= 44 px`).toBeGreaterThanOrEqual(MIN_TAP);
}

test('attaches, previews, removes and submits a downscaled screenshot in the report dialog', async ({ page, isMobile }) => {
  const press = (control: Locator) => (isMobile ? control.tap() : control.click());

  let uploadedContentType = '';
  let uploadedBody: Buffer | null = null;
  await page.route('**/__report', async route => {
    uploadedContentType = route.request().headers()['content-type'] ?? '';
    uploadedBody = route.request().postDataBuffer();
    await route.fulfill({ status: 202 });
  });

  await page.goto('/?debug&mockreport');
  await press(page.getByRole('button', { name: 'Play', exact: true }));

  if (isMobile) {
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    await press(page.locator('.dock').getByRole('button', { name: 'Menu' }));
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet).toBeVisible();
    await press(sheet.getByRole('button', { name: 'Report a bug' }));
  } else {
    await press(page.getByRole('button', { name: 'Report a bug' }));
  }

  const report = page.getByRole('dialog', { name: 'Report a bug' });
  await expect(report).toBeVisible();
  await report.locator('.modal-box').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => undefined));
  expect(await report.locator('.modal-box').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  await expectTapTarget(report.locator('.x'), 'Close × button');
  await expectTapTarget(report.locator('.report-attach-btn'), 'Attach screenshot button');
  await expectTapTarget(report.locator('.report-actions button').first(), 'Close action button');
  await expectTapTarget(report.locator('.report-actions .btn-main'), 'Send action button');

  // Build a genuine 2000×1200 PNG in the browser so we exercise real canvas downscaling (2000×1200 -> 1600×960).
  const pngBase64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 2000;
    c.height = 1200;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e65018';
    ctx.fillRect(0, 0, 2000, 1200);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(160, 160, 640, 360);
    return c.toDataURL('image/png').split(',')[1];
  });
  const pngBuffer = Buffer.from(pngBase64, 'base64');

  await report.getByLabel('Attach screenshot').setInputFiles({
    name: 'oversized-workshop.png',
    mimeType: 'image/png',
    buffer: pngBuffer,
  });

  const preview = report.getByAltText('Attached screenshot preview');
  await expect(preview).toBeVisible();
  const decodedSize = await preview.evaluate((img: HTMLImageElement) => ({
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    srcPrefix: img.src.slice(0, 24),
  }));
  expect(decodedSize.naturalWidth).toBe(1600);
  expect(decodedSize.naturalHeight).toBe(960);
  expect(decodedSize.srcPrefix).toMatch(/^data:image\/(webp|jpeg);/);

  const remove = report.getByRole('button', { name: 'Remove screenshot' });
  await expectTapTarget(remove, 'Remove screenshot button');
  await expectHealthy(page);

  await press(remove);
  await expect(preview).toHaveCount(0);
  await expect(report.locator('.report-attach-btn')).toBeVisible();

  // Re-attach via clipboard paste and submit the report.
  await page.evaluate(b64 => {
    const raw = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([raw], 'clipboard.png', { type: 'image/png' }));
    const field = document.querySelector<HTMLTextAreaElement>('dialog[open] textarea.report-text')!;
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, pngBase64);
  await expect(preview).toBeVisible();

  await report.getByRole('textbox', { name: 'Bug description' }).fill('Filament counter flickers when switching tabs');
  await press(report.getByRole('button', { name: 'Send', exact: true }));

  await expect(report.getByRole('status')).toHaveText('Thank you, the report reached the author.');
  await expect(preview).toHaveCount(0);
  expect(uploadedContentType).toMatch(/^multipart\/form-data;\s*boundary=/i);
  expect(uploadedBody).not.toBeNull();
  expect(uploadedBody!.byteLength).toBeLessThanOrEqual(410_000);
  expect(uploadedBody!.toString('latin1')).toContain('Filament counter flickers when switching tabs');
  await expectHealthy(page);
});
