// The app finds the receipt; it stores it with a 4% margin and OCR reads it with 2%.
// The photo is generated here; no image file is committed.
import { expect, test } from '@playwright/test';
import { CLIENT, jpegSize, mockSupabase, OCR_WORKER, RECEIPT_ON_STRIPES, receiptOnStripesJpeg, signIn } from './support';

type Sent = { width: number; height: number };

test.beforeEach(async ({ page }) => {
  await page.route(OCR_WORKER, (route) => route.abort());
  // Records the size of every image handed to a worker. The OCR copy is the only one.
  await page.addInitScript(() => {
    const sent: Sent[] = [];
    (window as unknown as { __e2eSent: Sent[] }).__e2eSent = sent;
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: [Transferable[]]) {
      const m = message as Partial<Sent>;
      if (typeof m?.width === 'number' && typeof m.height === 'number') sent.push({ width: m.width, height: m.height });
      return original.call(this, message, ...rest);
    } as typeof Worker.prototype.postMessage;
  });
});

test('a receipt on a busy background: only the receipt and its margin are stored, and OCR reads the receipt', async ({ page, context }, testInfo) => {
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'receipt.jpg',
    mimeType: 'image/jpeg',
    buffer: await receiptOnStripesJpeg(page),
  });

  await expect(page.getByText('Only the outlined part is kept.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Kept area' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('kept-area.png') });

  const ocrStarted = page.waitForRequest(/\/ppocr\.worker-/);
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });
  await ocrStarted;

  // The stored photo is the receipt plus a 4% margin each side (48 x 64 px), at the
  // photo's own resolution (sizing never enlarges), not the whole 1200 x 1600 photo.
  // Give or take a few pixels of the 256 px copy the app looked at (about 6 px here).
  const r = RECEIPT_ON_STRIPES;
  expect(state.uploads, 'only the stored photo is uploaded').toHaveLength(1);
  const stored = jpegSize(state.uploads[0]!.file);
  expect(Math.abs(stored.width - (r.width + 2 * 48))).toBeLessThanOrEqual(20);
  expect(Math.abs(stored.height - (r.height + 2 * 64))).toBeLessThanOrEqual(20);

  // OCR reads the receipt plus a 2% margin each side (24 x 32 px).
  const ocrCopies = await page.evaluate(() => (window as unknown as { __e2eSent: Sent[] }).__e2eSent);
  expect(ocrCopies).toHaveLength(1);
  const { width, height } = ocrCopies[0]!;
  expect(Math.abs(width - (r.width + 2 * 24))).toBeLessThanOrEqual(20);
  expect(Math.abs(height - (r.height + 2 * 32))).toBeLessThanOrEqual(20);
});
