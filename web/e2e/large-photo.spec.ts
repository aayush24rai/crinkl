// iPhone-size photos and rotated photos. The images are generated here; no image
// file is committed. The decode size math is unit-tested (src/photo/photo.test.ts).
import { expect, test, type Page } from '@playwright/test';
import { CLIENT, EXIF_HEADER, jpegSize, mockSupabase, OCR_WORKER, signIn, syntheticReceiptJpeg, withOrientation } from './support';

type Size = { width: number; height: number };

// How the test-only createImageBitmap wrapper behaves:
//   resize:      the browser's own, honouring the resize options;
//   wrong-size:  comes back at another size (100 x 75) than asked for. If the app
//                used it, the upload would be 100 x 75, so the size checks catch it;
//   reject:      fails.
// The last two must make the app draw the photo onto a canvas instead.
const MODES = ['resize', 'wrong-size', 'reject'] as const;
type Mode = (typeof MODES)[number];

async function wrapCreateImageBitmap(page: Page, mode: Mode) {
  await page.addInitScript((mode: Mode) => {
    const original = window.createImageBitmap.bind(window);
    const returned: Size[] = [];
    (window as unknown as { __e2eBitmaps: Size[] }).__e2eBitmaps = returned;
    window.createImageBitmap = (async (source: ImageBitmapSource, options?: ImageBitmapOptions) => {
      if (mode === 'reject') throw new Error('decode failed');
      const bitmap = await original(
        source,
        mode === 'wrong-size' ? { imageOrientation: 'from-image', resizeWidth: 100, resizeHeight: 75 } : options,
      );
      returned.push({ width: bitmap.width, height: bitmap.height });
      return bitmap;
    }) as typeof window.createImageBitmap;
  }, mode);
}

const bitmaps = (page: Page) => page.evaluate(() => (window as unknown as { __e2eBitmaps: Size[] }).__e2eBitmaps);

async function upload(page: Page, buffer: Buffer) {
  await page.locator('input[type="file"]').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 60_000 });
}

for (const mode of MODES) {
  test.describe(`createImageBitmap: ${mode}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.route(OCR_WORKER, (route) => route.abort());
      await wrapCreateImageBitmap(page, mode);
    });

    test('an 8064 x 6048 photo with no receipt found uploads at the 4000 px cap with no Exif', async ({ page, context }, testInfo) => {
      test.setTimeout(120_000);
      const state = await mockSupabase(context);
      await signIn(page);
      await page.goto(`/clients/${CLIENT.id}/capture`);
      const photo = await syntheticReceiptJpeg(page, 8064, 6048);
      expect(jpegSize(photo)).toEqual({ width: 8064, height: 6048 });

      // The OCR worker is started only after the OCR copy is built, so its request
      // shows that the copy was made at full size.
      const ocrStarted = page.waitForRequest(/\/ppocr\.worker-/, { timeout: 60_000 });
      await upload(page, photo);
      await ocrStarted;
      await page.screenshot({ path: testInfo.outputPath('large-photo.png') });
      const { file } = state.uploads[0]!;
      // The paper fills the frame, so no receipt is found and the density can't be
      // judged: the stored photo gets the 4000 px cap.
      expect(jpegSize(file)).toEqual({ width: 4000, height: 3000 });
      expect(file.indexOf(EXIF_HEADER), 'no Exif segment in the upload').toBe(-1);
      // Which decode path ran: the bitmaps the app got back. The first is the small
      // copy used to find the receipt (256 px); the second is the stored photo; the
      // third is the OCR copy (memory only), as large as iOS Safari's 4096 x 4096
      // canvas limit allows. It is decoded even though OCR then fails here.
      const expected = {
        resize: [{ width: 256, height: 192 }, { width: 4000, height: 3000 }, { width: 4729, height: 3547 }],
        'wrong-size': [{ width: 100, height: 75 }, { width: 100, height: 75 }, { width: 100, height: 75 }],
        reject: [],
      };
      expect(await bitmaps(page)).toEqual(expected[mode]);
      expect(state.uploads, 'the OCR copy is never uploaded').toHaveLength(1);
    });

    test('a photo with EXIF orientation 6 is uploaded upright', async ({ page, context }) => {
      const state = await mockSupabase(context);
      await signIn(page);
      await page.goto(`/clients/${CLIENT.id}/capture`);
      // Stored 900 x 1200; displayed rotated, so upright it is 1200 x 900.
      await upload(page, withOrientation(await syntheticReceiptJpeg(page), 6));
      const { file } = state.uploads[0]!;
      expect(jpegSize(file)).toEqual({ width: 1200, height: 900 });
      expect(file.indexOf(EXIF_HEADER)).toBe(-1);
    });
  });
}
