// The app finds the receipt and reads only that part; the stored photo stays whole.
// The photo is generated here; no image file is committed.
import { expect, test } from '@playwright/test';
import { CLIENT, jpegSize, mockSupabase, RECEIPT_ON_STRIPES, receiptOnStripesJpeg, signIn } from './support';

type Encoded = { type: string; width: number; height: number };

test.beforeEach(async ({ page }) => {
  await page.route('**/tesseract/**', (route) => route.abort());
  // Records every canvas encode. The OCR copy is the only PNG the app makes.
  await page.addInitScript(() => {
    const encoded: Encoded[] = [];
    (window as unknown as { __e2eEncoded: Encoded[] }).__e2eEncoded = encoded;
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      encoded.push({ type: type ?? 'image/png', width: this.width, height: this.height });
      original.call(this, callback, type, quality);
    };
  });
});

test('a receipt on a busy background: OCR reads the receipt, the whole photo is stored', async ({ page, context }, testInfo) => {
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'receipt.jpg',
    mimeType: 'image/jpeg',
    buffer: await receiptOnStripesJpeg(page),
  });

  await expect(page.getByText('Reading only the outlined area.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Reading area' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('reading-area.png') });

  const ocrStarted = page.waitForRequest(/\/tesseract\//);
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });
  await ocrStarted;

  expect(state.uploads, 'only the stored photo is uploaded').toHaveLength(1);
  expect(jpegSize(state.uploads[0]!.file)).toEqual({ width: 1200, height: 1600 });

  // The receipt plus a 2% margin each side (24 x 32 px), give or take a few pixels
  // of the 256 px copy the app looked at (about 6 px here).
  const encoded = await page.evaluate(() => (window as unknown as { __e2eEncoded: Encoded[] }).__e2eEncoded);
  const ocrCopies = encoded.filter((e) => e.type === 'image/png');
  expect(ocrCopies).toHaveLength(1);
  const { width, height } = ocrCopies[0]!;
  const r = RECEIPT_ON_STRIPES;
  expect(Math.abs(width - (r.width + 2 * 24))).toBeLessThanOrEqual(20);
  expect(Math.abs(height - (r.height + 2 * 32))).toBeLessThanOrEqual(20);
});
