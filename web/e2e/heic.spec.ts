// iPhones save HEIC by default. Safari decodes it, so it is cleaned up and uploaded
// as JPEG; Chromium can't, so the photo is rejected with what to do instead. The
// HEIC is generated at runtime with macOS sips; no image file is committed.
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { CLIENT, EXIF_HEADER, heicWithSips, jpegSize, mockSupabase, OCR_WORKER, signIn, syntheticReceiptJpeg } from './support';

// Just a HEIF 'ftyp' box: enough for Chromium to refuse it, where sips isn't available.
const MINIMAL_HEIF = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'binary')]);

test.beforeEach(async ({ page }) => {
  await page.route(OCR_WORKER, (route) => route.abort());
});

test('in Safari a HEIC photo is uploaded as a clean JPEG', async ({ page, context, browserName }, testInfo) => {
  test.skip(browserName !== 'webkit', 'only WebKit decodes HEIC');
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  mkdirSync(testInfo.outputDir, { recursive: true });
  const heic = heicWithSips(await syntheticReceiptJpeg(page), testInfo.outputDir);
  test.skip(!heic, 'needs macOS sips to make a HEIC');
  expect(heic!.subarray(4, 12).toString('latin1')).toBe('ftypheic');

  await page.locator('input[type="file"]').setInputFiles({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: heic! });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });

  const { file, body } = state.uploads[0]!;
  expect([...file.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(jpegSize(file)).toEqual({ width: 900, height: 1200 });
  for (const bytes of [file, body]) expect(bytes.indexOf(EXIF_HEADER), 'no Exif in the upload').toBe(-1);
  expect(file.includes(Buffer.from('ftyp')), 'the HEIC itself is not uploaded').toBe(false);
});

test('in Chromium a HEIC photo is rejected and nothing is written', async ({ page, context, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Chromium does not decode HEIC');
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);
  mkdirSync(testInfo.outputDir, { recursive: true });
  const heic = heicWithSips(await syntheticReceiptJpeg(page), testInfo.outputDir) ?? MINIMAL_HEIF;

  await page.locator('input[type="file"]').setInputFiles({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: heic });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByRole('alert')).toContainText(
    "This photo format isn't supported in this browser. Use Safari, or save the photo as JPEG.",
  );
  expect(state.writes).toEqual([]);
  expect(state.uploads).toEqual([]);
});
