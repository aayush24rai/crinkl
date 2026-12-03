// Manual crop is optional; when used, only the cropped part is uploaded.
import { expect, test } from '@playwright/test';
import { CLIENT, jpegSize, mockSupabase, OCR_WORKER, signIn, syntheticReceiptJpeg } from './support';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.route(OCR_WORKER, (route) => route.abort());
});

test('dragging a corner crops the uploaded image', async ({ page, context }, testInfo) => {
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  // 900 x 1200 synthetic photo.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'receipt.jpg',
    mimeType: 'image/jpeg',
    buffer: await syntheticReceiptJpeg(page),
  });

  await page.getByRole('button', { name: 'Crop' }).click();
  await expect(page.getByRole('heading', { name: 'Crop photo' })).toBeVisible();
  const stage = (await page.locator('.crop-stage').boundingBox())!;
  const handle = (await page.getByRole('slider', { name: 'bottom right corner' }).boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.screenshot({ path: testInfo.outputPath('crop.png') });
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Ready to upload (cropped)')).toBeVisible();

  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });
  const size = jpegSize(state.uploads[0]!.file);
  expect(size.width).toBeGreaterThan(400);
  expect(size.width).toBeLessThan(500);
  expect(size.height).toBeGreaterThan(550);
  expect(size.height).toBeLessThan(650);
});
