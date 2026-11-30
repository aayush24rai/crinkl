// ADR 0015: an uploaded photo with EXIF (including GPS) comes out without it, and
// a photo that can't be processed is rejected without writing anything. The test
// photos are generated here; no image file is committed.
import { expect, test } from '@playwright/test';
import { CLIENT, jpegFromMultipart, mockSupabase, signIn, syntheticReceiptJpeg, withExif } from './support';

const EXIF_HEADER = Buffer.from('Exif\0\0', 'binary');
const CANARY = 'CRINKL-EXIF-CANARY-1f3a';

test.beforeEach(async ({ page }) => {
  // Tesseract isn't under test here; keep the specs fast.
  await page.route('**/tesseract/**', (route) => route.abort());
});

test('EXIF and GPS are stripped before upload', async ({ page, context }) => {
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);

  const photo = withExif(await syntheticReceiptJpeg(page), CANARY);
  // The fixture really carries EXIF, GPS and the canary.
  expect(photo.indexOf(EXIF_HEADER)).toBeGreaterThan(0);
  expect(photo.includes(CANARY)).toBe(true);

  await page.locator('input[type="file"]').setInputFiles({ name: 'with-exif.jpg', mimeType: 'image/jpeg', buffer: photo });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 30_000 });

  expect(state.uploads).toHaveLength(1);
  const body = state.uploads[0]!.body;
  const uploaded = jpegFromMultipart(body);
  expect(uploaded.length).toBeGreaterThan(1000);
  expect([...uploaded.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(body.indexOf(EXIF_HEADER), 'no Exif segment in the upload').toBe(-1);
  expect(body.includes(CANARY), 'no EXIF text in the upload').toBe(false);
  expect(uploaded.equals(photo)).toBe(false);
});

test('a photo that cannot be read is rejected and nothing is written', async ({ page, context }) => {
  const state = await mockSupabase(context);
  await signIn(page);
  await page.goto(`/clients/${CLIENT.id}/capture`);

  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('not an image the browser can decode'),
  });
  await page.getByRole('button', { name: 'Upload 1 receipt' }).click();
  await expect(page.getByRole('alert')).toContainText("This photo can't be read");
  expect(state.writes).toEqual([]);
  expect(state.uploads).toEqual([]);
});
